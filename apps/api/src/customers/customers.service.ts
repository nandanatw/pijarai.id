import { Injectable, ConflictException } from "@nestjs/common";
import { CustomerRole, CustomerStatus, TokenTier } from "@pijarai/types";
import { PrismaService } from "../prisma";
import { AuthService } from "../auth/auth.service";
import { KeysService } from "../keys/keys.service";
import { EmailVerificationService } from "./email-verification.service";

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly keys: KeysService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  /**
   * Provision a new customer: create the account, both token vaults
   * (REGULAR + PREMIUM), and the mirror 9Router key.
   */
  async register(input: { email: string; name: string; password: string }) {
    const existing = await this.prisma.customer.findUnique({ where: { email: input.email } });
    if (existing) throw new ConflictException("Email already registered");

    const customer = await this.prisma.customer.create({
      data: {
        email: input.email,
        name: input.name,
        role: CustomerRole.CUSTOMER,
        status: CustomerStatus.ACTIVE,
        passwordHash: await this.auth.hashPassword(input.password),
      },
    });

    await this.prisma.tokenVault.createMany({
      data: [
        { customerId: customer.id, tier: TokenTier.REGULAR, balanceTokens: 0n },
        { customerId: customer.id, tier: TokenTier.PREMIUM, balanceTokens: 0n },
      ],
    });

    // Best-effort: provision the mirror upstream key. If the upstream is
    // unreachable (e.g. reseller access pending), onboarding still succeeds and
    // the key can be created later via retry.
    await this.keys.ensureMirrorKey(customer.id).catch(() => undefined);

    // Best-effort: send the verification email. Registration must not fail if
    // Brevo is unconfigured or temporarily down — the link can be resent.
    await this.emailVerification
      .issue({ id: customer.id, email: customer.email, name: customer.name })
      .catch(() => undefined);

    return {
      id: customer.id,
      email: customer.email,
      name: customer.name,
      role: customer.role,
      status: customer.status,
      emailVerified: customer.emailVerified,
    };
  }

  /**
   * Provision a customer from the admin panel: the admin vouches for the email,
   * so the account is created verified and no verification email is sent. Same
   * vaults + mirror-key provisioning as self-registration.
   */
  async registerByAdmin(input: { email: string; name: string; password: string }) {
    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.customer.findUnique({ where: { email } });
    if (existing) throw new ConflictException("Email already registered");

    const customer = await this.prisma.customer.create({
      data: {
        email,
        name: input.name,
        role: CustomerRole.CUSTOMER,
        status: CustomerStatus.ACTIVE,
        emailVerified: true,
        passwordHash: await this.auth.hashPassword(input.password),
      },
    });

    await this.prisma.tokenVault.createMany({
      data: [
        { customerId: customer.id, tier: TokenTier.REGULAR, balanceTokens: 0n },
        { customerId: customer.id, tier: TokenTier.PREMIUM, balanceTokens: 0n },
      ],
    });

    // Best-effort mirror key; the admin can provision it later if the upstream
    // is not reachable at creation time.
    await this.keys.ensureMirrorKey(customer.id).catch(() => undefined);

    return {
      id: customer.id,
      email: customer.email,
      name: customer.name,
      role: customer.role,
      status: customer.status,
      emailVerified: customer.emailVerified,
    };
  }

  /** Resend the verification email for an unverified account. */
  async resendVerification(email: string): Promise<{ sent: boolean }> {
    const customer = await this.prisma.customer.findUnique({ where: { email } });
    // Do not leak whether the email exists.
    if (!customer || customer.emailVerified) return { sent: false };
    const { sent } = await this.emailVerification.issue({
      id: customer.id,
      email: customer.email,
      name: customer.name,
    });
    return { sent };
  }
}
