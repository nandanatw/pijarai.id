import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { TokenTier } from "@pijarai/types";
import { PrismaService } from "../prisma";
import { MailService } from "../mail/mail.service";

export interface UpstreamQuotaView {
  tier: TokenTier;
  balanceTokens: number;
  thresholdTokens: number;
  /** Tokens consumed from PijarAI usage since the last manual `checkedAt`. */
  consumedSinceCheck: number;
  /** balanceTokens - consumedSinceCheck (never below zero). */
  remainingTokens: number;
  exhausted: boolean;
  exhaustedAt: string | null;
  note: string | null;
  checkedAt: string;
}

/**
 * Tracks upstream (WeizeRouter) token quota per vault. WeizeRouter exposes no
 * public balance API, so an admin records the balance manually; consumption is
 * derived from our own settled UsageRecord rows. The `exhausted` flag is also
 * set automatically when the upstream returns HTTP 402.
 */
@Injectable()
export class UpstreamQuotaService {
  private readonly logger = new Logger(UpstreamQuotaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  private async ensureRow(tier: TokenTier) {
    const existing = await this.prisma.upstreamBalance.findUnique({ where: { tier } });
    if (existing) return existing;
    return this.prisma.upstreamBalance.create({ data: { tier } });
  }

  /** True when the tier is currently blocked for selling (upstream out of quota). */
  async isExhausted(tier: TokenTier): Promise<boolean> {
    const row = await this.prisma.upstreamBalance.findUnique({ where: { tier } });
    return Boolean(row?.exhausted);
  }

  async list(): Promise<UpstreamQuotaView[]> {
    const views: UpstreamQuotaView[] = [];
    for (const tier of [TokenTier.REGULAR, TokenTier.PREMIUM]) {
      views.push(await this.view(tier));
    }
    return views;
  }

  async view(tier: TokenTier): Promise<UpstreamQuotaView> {
    const row = await this.ensureRow(tier);
    const consumed = await this.consumedSince(tier, row.checkedAt);
    const remaining = Number(row.balanceTokens) - consumed;
    return {
      tier,
      balanceTokens: Number(row.balanceTokens),
      thresholdTokens: Number(row.thresholdTokens),
      consumedSinceCheck: consumed,
      remainingTokens: Math.max(remaining, 0),
      exhausted: row.exhausted,
      exhaustedAt: row.exhaustedAt?.toISOString() ?? null,
      note: row.note,
      checkedAt: row.checkedAt.toISOString(),
    };
  }

  /** Sum billed tokens for the tier from settled usage after `since`. */
  private async consumedSince(tier: TokenTier, since: Date): Promise<number> {
    const agg = await this.prisma.usageRecord.aggregate({
      where: { tier, status: "SETTLED", settled: true, createdAt: { gte: since } },
      _sum: { billedTokens: true },
    });
    return Number(agg._sum.billedTokens ?? 0n);
  }

  /**
   * Admin sets the balance observed in the WeizeRouter panel (resets the
   * consumption counter). A confirmed positive reading clears exhaustion; an
   * explicit zero keeps the tier blocked.
   */
  async setBalance(input: {
    tier: TokenTier;
    balanceTokens: number;
    thresholdTokens?: number;
    note?: string;
  }) {
    await this.ensureRow(input.tier);
    const balance = toWholeTokens(input.balanceTokens);
    const updated = await this.prisma.upstreamBalance.update({
      where: { tier: input.tier },
      data: {
        balanceTokens: balance,
        ...(input.thresholdTokens !== undefined
          ? { thresholdTokens: toWholeTokens(input.thresholdTokens) }
          : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
        checkedAt: new Date(),
        exhausted: balance === 0n,
        exhaustedAt: balance === 0n ? new Date() : null,
      },
    });
    return this.view(updated.tier as TokenTier);
  }

  async setThreshold(tier: TokenTier, thresholdTokens: number) {
    await this.ensureRow(tier);
    await this.prisma.upstreamBalance.update({
      where: { tier },
      data: { thresholdTokens: toWholeTokens(thresholdTokens) },
    });
    return this.view(tier);
  }

  /**
   * Mark a tier exhausted (called when the upstream returns HTTP 402). Sends an
   * alert email once per transition; idempotent while already exhausted.
   */
  async markExhausted(tier: TokenTier, reason: string): Promise<void> {
    const row = await this.ensureRow(tier);
    if (row.exhausted) return;
    await this.prisma.upstreamBalance.update({
      where: { tier },
      data: { exhausted: true, exhaustedAt: new Date(), note: reason },
    });
    this.logger.error(`Upstream ${tier} marked exhausted: ${reason}`);
    await this.alert(tier, reason);
  }

  /**
   * Clear the exhaustion flag (admin confirms the upstream was topped up).
   * Requires a recorded positive balance; a zero reading must be updated first.
   */
  async clearExhausted(tier: TokenTier) {
    const row = await this.ensureRow(tier);
    if (row.balanceTokens <= 0n) {
      throw new BadRequestException("Catat saldo upstream positif terlebih dahulu");
    }
    const result = await this.prisma.upstreamBalance.updateMany({
      where: { tier, balanceTokens: { gt: 0n } },
      data: { exhausted: false, exhaustedAt: null },
    });
    if (!result.count) throw new BadRequestException("Pembacaan saldo berubah; muat ulang");
    return this.view(tier);
  }

  /** Emit a low-balance / exhausted alert to configured admin recipients. */
  private async alert(tier: TokenTier, reason: string): Promise<void> {
    const recipients = (process.env.ALERT_EMAIL_TO ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (recipients.length === 0) {
      this.logger.warn(`No ALERT_EMAIL_TO configured; upstream ${tier} alert not emailed`);
      return;
    }
    const subject = `[PijarAI] Tindakan diperlukan: kuota upstream ${tier} habis`;
    const html = `<p><strong>Tindakan diperlukan:</strong> kuota upstream WeizeRouter untuk vault <strong>${tier}</strong> habis.</p>
<p>Alasan: ${escapeHtml(reason)}</p>
<p>Model tier ${tier} otomatis ditolak. Tambah saldo di WeizeRouter, lalu catat saldo positif untuk tier ${tier} di Console → Kuota Upstream (/admin/upstream-quota).</p>`;
    for (const to of recipients) {
      await this.mail.send({ to, subject, html }).catch(() => undefined);
    }
  }
}

/**
 * Coerce an admin-entered token amount to a non-negative whole BigInt. Fractions
 * are rounded; values beyond safe-integer range are clamped to avoid overflow.
 */
function toWholeTokens(value: number): bigint {
  if (!Number.isFinite(value)) return 0n;
  const rounded = Math.round(value);
  const safe = Math.max(Math.min(rounded, Number.MAX_SAFE_INTEGER), 0);
  return BigInt(safe);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}
