import { Injectable, Logger, NotFoundException, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash, randomBytes } from "node:crypto";
import { PrismaService } from "../prisma";
import { MailService } from "../mail/mail.service";

/**
 * Issues and consumes email-verification tokens. Only the SHA-256 hash of the
 * token is stored; the raw value travels only in the emailed link.
 */
@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  private hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  /** Create a fresh token (invalidating prior ones) and email the verify link. */
  async issue(customer: { id: string; email: string; name: string }): Promise<{ sent: boolean; link: string }> {
    const ttl = this.config.get<number>("emailVerification.tokenTtlSeconds") ?? 86_400;
    const raw = randomBytes(32).toString("base64url");

    // Invalidate outstanding tokens for this customer.
    await this.prisma.emailVerification.updateMany({
      where: { customerId: customer.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await this.prisma.emailVerification.create({
      data: {
        customerId: customer.id,
        tokenHash: this.hash(raw),
        expiresAt: new Date(Date.now() + ttl * 1000),
      },
    });

    const consoleBase = this.config.get<string>("consoleBaseUrl") ?? "http://localhost:3002";
    const link = `${consoleBase}/verify-email?token=${raw}`;
    const sent = await this.mail.send({
      to: customer.email,
      toName: customer.name,
      subject: "Verifikasi email PijarAI Anda",
      html: verificationEmailHtml(customer.name, link),
      text: `Verifikasi email PijarAI Anda: ${link}`,
    });
    if (!sent) this.logger.warn(`Verification link (provider unconfigured): ${link}`);
    return { sent, link };
  }

  /** Consume a token and mark the customer verified. Idempotent per token. */
  async verify(rawToken: string): Promise<{ email: string }> {
    const record = await this.prisma.emailVerification.findUnique({
      where: { tokenHash: this.hash(rawToken) },
      include: { customer: true },
    });
    if (!record) throw new NotFoundException("Token verifikasi tidak valid");
    if (record.consumedAt) throw new BadRequestException("Token sudah digunakan");
    if (record.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException("Token kedaluwarsa");
    }

    await this.prisma.$transaction([
      this.prisma.emailVerification.update({
        where: { id: record.id },
        data: { consumedAt: new Date() },
      }),
      this.prisma.customer.update({
        where: { id: record.customerId },
        data: { emailVerified: true },
      }),
    ]);
    return { email: record.customer.email };
  }
}

function verificationEmailHtml(name: string, link: string): string {
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#0b1020;color:#e8ecf8;padding:32px">
  <div style="max-width:520px;margin:auto;background:#141a2e;border:1px solid #26304d;border-radius:14px;padding:28px">
    <h2 style="margin:0 0 8px">Halo ${escapeHtml(name)} 👋</h2>
    <p style="color:#8b97b8">Terima kasih telah mendaftar di <strong style="color:#e8ecf8">PijarAI</strong>. Klik tombol di bawah untuk memverifikasi email Anda.</p>
    <p style="text-align:center;margin:28px 0">
      <a href="${link}" style="background:#5b8cff;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;display:inline-block">Verifikasi Email</a>
    </p>
    <p style="color:#8b97b8;font-size:13px">Atau salin tautan ini: <br/><span style="color:#5b8cff">${link}</span></p>
    <p style="color:#8b97b8;font-size:12px">Jika Anda tidak mendaftar, abaikan email ini.</p>
    <hr style="border:none;border-top:1px solid #26304d"/>
    <p style="color:#8b97b8;font-size:12px">PijarAI — Satu API, Banyak Kemungkinan.</p>
  </div>
</body></html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}
