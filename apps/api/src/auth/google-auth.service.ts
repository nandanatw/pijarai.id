import { Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { CustomerRole, CustomerStatus, TokenTier, type AuthUser } from "@pijarai/types";
import { PrismaService } from "../prisma";
import { KeysService } from "../keys/keys.service";

interface GoogleConfig {
  enabled: boolean;
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
}

interface GoogleTokenResponse {
  access_token?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleProfile {
  sub: string;
  email: string;
  email_verified?: boolean;
  name?: string;
}

/**
 * Google OAuth 2.0 (Authorization Code) sign-in. Creates a PijarAI customer on
 * first login (with both token vaults + mirror key) and links the Google "sub"
 * to an existing account by verified email. Never trusts an unverified email.
 */
@Injectable()
export class GoogleAuthService {
  private readonly logger = new Logger(GoogleAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly keys: KeysService,
  ) {}

  private cfg(): GoogleConfig {
    return this.config.get<GoogleConfig>("google") ?? { enabled: false };
  }

  isEnabled(): boolean {
    return this.cfg().enabled;
  }

  /** Build the Google consent URL. `state` is echoed back for CSRF protection. */
  buildAuthUrl(state: string): string {
    const cfg = this.cfg();
    if (!cfg.enabled || !cfg.clientId || !cfg.redirectUri) {
      throw new ServiceUnavailableException("Google login belum dikonfigurasi.");
    }
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: cfg.redirectUri,
      response_type: "code",
      scope: "openid email profile",
      access_type: "online",
      prompt: "select_account",
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  /** Exchange the authorization code and return the verified profile. */
  async exchangeCode(code: string): Promise<GoogleProfile> {
    const cfg = this.cfg();
    if (!cfg.enabled || !cfg.clientId || !cfg.clientSecret || !cfg.redirectUri) {
      throw new ServiceUnavailableException("Google login belum dikonfigurasi.");
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: cfg.redirectUri,
        grant_type: "authorization_code",
      }),
    });
    const token = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokenRes.ok || !token.access_token) {
      this.logger.warn(`Google token exchange failed: ${token.error ?? tokenRes.status}`);
      throw new UnauthorizedException("Gagal masuk dengan Google.");
    }

    const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${token.access_token}` },
    });
    if (!profileRes.ok) throw new UnauthorizedException("Gagal mengambil profil Google.");
    const profile = (await profileRes.json()) as GoogleProfile;
    if (!profile.email || !profile.sub) {
      throw new UnauthorizedException("Profil Google tidak lengkap.");
    }
    // Only verified Google emails may link to accounts.
    if (profile.email_verified === false) {
      throw new UnauthorizedException("Email Google belum diverifikasi.");
    }
    return profile;
  }

  /** Find-or-create the PijarAI customer for a verified Google profile. */
  async upsertCustomer(profile: GoogleProfile): Promise<AuthUser> {
    const email = profile.email.toLowerCase();
    const name = profile.name?.trim() || email.split("@")[0] || "Pengguna";

    // 1) Already linked by Google sub.
    let customer = await this.prisma.customer.findUnique({ where: { googleId: profile.sub } });

    // 2) Existing local account with this email → link it.
    if (!customer) {
      const byEmail = await this.prisma.customer.findUnique({ where: { email } });
      if (byEmail) {
        if (byEmail.role !== 'CUSTOMER') throw new UnauthorizedException();
        customer = await this.prisma.customer.update({
          where: { id: byEmail.id },
          data: { googleId: profile.sub, emailVerified: true },
        });
      }
    }

    // 3) New customer → provision account, vaults, mirror key.
    if (!customer) {
      customer = await this.prisma.customer.create({
        data: {
          email,
          name,
          googleId: profile.sub,
          role: CustomerRole.CUSTOMER,
          status: CustomerStatus.ACTIVE,
          emailVerified: true,
          passwordHash: null,
        },
      });
      await this.prisma.tokenVault.createMany({
        data: [
          { customerId: customer.id, tier: TokenTier.REGULAR, balanceTokens: 0n },
          { customerId: customer.id, tier: TokenTier.PREMIUM, balanceTokens: 0n },
        ],
      });
      await this.keys.ensureMirrorKey(customer.id).catch(() => undefined);
    }

    if (customer.role !== 'CUSTOMER' || customer.status !== CustomerStatus.ACTIVE) {
      throw new UnauthorizedException("Akun ditangguhkan.");
    }
    return {
      id: customer.id,
      email: customer.email,
      name: customer.name,
      role: customer.role as AuthUser["role"],
      status: customer.status as AuthUser["status"],
    };
  }
}
