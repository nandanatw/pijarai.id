import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash, randomBytes } from "node:crypto";
import { PrismaService } from "../prisma";
import { MailService } from "../mail/mail.service";
import { AuthService } from "./auth.service";

/**
 * Password reset (forgot) and authenticated password change. Reset tokens are
 * stored hashed (SHA-256) and consumed once; issuing a new token invalidates any
 * outstanding one. Consuming a token also revokes every refresh token so a
 * stolen session cannot survive a password reset.
 */
@Injectable()
export class PasswordService {
  private readonly logger = new Logger(PasswordService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  private hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  /** Always resolves (never reveals whether the email exists). */
  async requestReset(email: string): Promise<{ sent: boolean }> {
    const customer = await this.prisma.customer.findUnique({ where: { email } });
    if (!customer) return { sent: false };

    const ttl = this.config.get<number>("passwordReset.tokenTtlSeconds") ?? 3600;
    const raw = randomBytes(32).toString("base64url");

    await this.prisma.passwordReset.updateMany({
      where: { customerId: customer.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await this.prisma.passwordReset.create({
      data: {
        customerId: customer.id,
        tokenHash: this.hash(raw),
        expiresAt: new Date(Date.now() + ttl * 1000),
      },
    });

    const consoleBase = this.config.get<string>("consoleBaseUrl") ?? "http://localhost:3002";
    const link = `${consoleBase}/reset-password?token=${raw}`;
    const sent = await this.mail.send({
      to: customer.email,
      toName: customer.name,
      subject: "Atur ulang kata sandi akun Anda",
      html: resetEmailHtml(customer.name, link),
      text: `Buka tautan berikut untuk mengatur ulang kata sandi: ${link}`,
    });
    // Never log the reset link (it carries the token) in production.
    if (!sent && this.config.get<string>("nodeEnv") !== "production") {
      this.logger.warn(`Reset link (provider unconfigured): ${link}`);
    }
    return { sent };
  }

  /** Consume a reset token, set the new password, and revoke all sessions. */
  async reset(rawToken: string, newPassword: string): Promise<{ ok: true }> {
    const record = await this.prisma.passwordReset.findUnique({
      where: { tokenHash: this.hash(rawToken) },
    });
    if (!record) throw new BadRequestException("Token reset tidak valid");
    if (record.consumedAt) throw new BadRequestException("Token sudah digunakan");
    if (record.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException("Token kedaluwarsa");
    }

    const passwordHash = await this.auth.hashPassword(newPassword);
    await this.prisma.$transaction([
      this.prisma.passwordReset.update({
        where: { id: record.id },
        data: { consumedAt: new Date() },
      }),
      this.prisma.customer.update({
        where: { id: record.customerId },
        data: { passwordHash },
      }),
      this.prisma.refreshToken.updateMany({
        where: { customerId: record.customerId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { ok: true };
  }

  /** Authenticated password change; verifies the current password first. */
  async change(customerId: string, currentPassword: string, newPassword: string): Promise<{ ok: true }> {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new BadRequestException("Akun tidak ditemukan");
    // Google-only accounts have no current password to verify.
    if (!customer.passwordHash) {
      throw new BadRequestException("Akun ini masuk lewat Google. Atur kata sandi lewat reset password.");
    }
    const ok = await this.auth.verifyPassword(customer.passwordHash, currentPassword);
    if (!ok) throw new BadRequestException("Kata sandi saat ini salah");

    const passwordHash = await this.auth.hashPassword(newPassword);
    await this.prisma.$transaction([
      this.prisma.customer.update({ where: { id: customerId }, data: { passwordHash } }),
      this.prisma.refreshToken.updateMany({
        where: { customerId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { ok: true };
  }
}

function resetEmailHtml(name: string, link: string): string {
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#0b1020;color:#e8ecf8;padding:32px">
  <div style="max-width:520px;margin:auto;background:#141a2e;border:1px solid #26304d;border-radius:14px;padding:28px">
    <h2 style="margin:0 0 8px">Atur ulang kata sandi</h2>
    <p style="color:#8b97b8">Halo ${escapeHtml(name)}, kami menerima permintaan untuk mengatur ulang kata sandi akun Anda. Klik tombol di bawah untuk membuat kata sandi baru.</p>
    <p style="text-align:center;margin:28px 0">
      <a href="${link}" style="background:#5b8cff;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;display:inline-block">Atur Ulang</a>
    </p>
    <p style="color:#8b97b8;font-size:13px">Atau salin tautan ini:<br/><span style="color:#5b8cff">${link}</span></p>
    <p style="color:#8b97b8;font-size:12px">Jika Anda tidak meminta ini, abaikan email ini. Kata sandi tidak akan berubah.</p>
  </div>
</body></html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}
