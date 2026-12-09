import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { CustomerStatus, type AuthUser } from "@pijarai/types";
import { PrismaService } from "../prisma";
import { generateRefreshToken, hashRefreshToken } from "../common/refresh-token.util";
import { AuthService } from "./auth.service";

@Injectable()
export class RefreshTokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  async issue(customerId: string): Promise<string> {
    const { raw, hash } = generateRefreshToken();
    const ttlSeconds = this.config.get<number>("jwtRefreshTtl") ?? 2_592_000;
    await this.prisma.refreshToken.create({
      data: {
        customerId,
        tokenHash: hash,
        expiresAt: new Date(Date.now() + ttlSeconds * 1000),
      },
    });
    return raw;
  }

  async rotate(raw: string) {
    const hash = hashRefreshToken(raw);
    const record = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hash } });
    if (!record || record.revokedAt || record.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException("Invalid refresh token");
    }
    const customer = await this.prisma.customer.findUnique({ where: { id: record.customerId } });
    if (!customer || customer.role !== 'CUSTOMER') throw new UnauthorizedException("Invalid refresh token");
    // A suspended account must not be able to keep minting access tokens.
    if (customer.status !== CustomerStatus.ACTIVE) {
      throw new UnauthorizedException("Account suspended");
    }

    // Atomic conditional revoke: exactly one concurrent rotation can win, so a
    // replayed token cannot mint multiple successors.
    const revoked = await this.prisma.refreshToken.updateMany({
      where: { id: record.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count !== 1) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    const user = {
      id: customer.id,
      email: customer.email,
      name: customer.name,
      role: customer.role as AuthUser["role"],
      status: customer.status as AuthUser["status"],
    };
    const accessToken = await this.auth.issueAccessToken(user);
    const newRefresh = await this.issue(customer.id);
    return { accessToken, refreshToken: newRefresh, user };
  }

  /** Revoke every active refresh token for a customer (server-side logout). */
  async revokeAll(customerId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { customerId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
