import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import * as argon2 from "argon2";
import { CustomerRole, CustomerStatus, type AuthUser } from "@pijarai/types";
import { PrismaService } from "../prisma";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verifyPassword(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  async validateCredentials(email: string, password: string): Promise<AuthUser> {
    const customer = await this.prisma.customer.findUnique({ where: { email } });
    if (!customer || customer.role !== 'CUSTOMER' || !customer.passwordHash) {
      // No password (Google-only account) → same generic error, no info leak.
      throw new UnauthorizedException("Invalid credentials");
    }
    const ok = await this.verifyPassword(customer.passwordHash, password);
    if (!ok) throw new UnauthorizedException("Invalid credentials");
    if (customer.status !== CustomerStatus.ACTIVE) {
      throw new UnauthorizedException("Account suspended");
    }
    if (
      this.config.get<boolean>("emailVerification.requireVerification") &&
      !customer.emailVerified
    ) {
      throw new UnauthorizedException("Email belum diverifikasi");
    }
    return toAuthUser(customer);
  }

  async issueAccessToken(user: AuthUser): Promise<string> {
    if (user.role !== 'CUSTOMER') throw new UnauthorizedException();
    return this.jwt.signAsync(
      { sub: user.id, email: user.email, role: user.role },
      {
        secret: this.config.get<string>("jwtAccessSecret"),
        expiresIn: this.config.get<number>("jwtAccessTtl") ?? 900,
      },
    );
  }

  async verifyAccessToken(token: string): Promise<AuthUser> {
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token, {
        secret: this.config.get<string>("jwtAccessSecret"),
      });
      const customer = await this.prisma.customer.findUnique({ where: { id: payload.sub } });
      if (!customer || customer.role !== 'CUSTOMER') throw new UnauthorizedException();
      if (customer.status !== CustomerStatus.ACTIVE) {
        throw new UnauthorizedException("Account suspended");
      }
      return toAuthUser(customer);
    } catch {
      throw new UnauthorizedException("Invalid or expired token");
    }
  }
}

function toAuthUser(customer: {
  id: string;
  email: string;
  name: string;
  role: CustomerRole | string;
  status: CustomerStatus | string;
}): AuthUser {
  return {
    id: customer.id,
    email: customer.email,
    name: customer.name,
    role: customer.role as CustomerRole,
    status: customer.status as CustomerStatus,
  };
}
