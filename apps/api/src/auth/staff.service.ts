import { ForbiddenException, Injectable, Logger, Optional, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CustomerRole, CustomerStatus } from '@pijarai/types';
import { randomBytes, createHash } from 'node:crypto';
import { PrismaService } from '../prisma';
import { AuthService } from './auth.service';
import { LoginLimiterService } from '../common/login-limiter.service';
import { MetricsService } from '../metrics/metrics.service';

const cookieName = '__Host-pijar_staff';
const ttl = 8 * 3600;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const cookie = (token: string, age: number) => `${cookieName}=${token}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
const identity = ({id,email,name,role,permissions}: {id:string;email:string;name:string;role?:string;permissions?:string[]}) => ({
  id,email,name,role:CustomerRole.ADMIN,status:CustomerStatus.ACTIVE,
  staffRole:(role === 'owner' ? 'owner' : 'staff') as 'owner'|'staff',
  permissions:permissions ?? [],
});

@Injectable()
export class StaffService {
  constructor(private readonly db: PrismaService, private readonly config: ConfigService, private readonly passwords: AuthService, private readonly limiter: LoginLimiterService, @Optional() private readonly metrics?: MetricsService) {}

  requireOrigin(origin?: string) {
    const trusted = this.config.get<string>('STAFF_CONSOLE_ORIGIN');
    if (!trusted || !trusted.startsWith('https://')) throw new ForbiddenException('Untrusted console origin');
    // A host rename (e.g. console.pijarai.id -> dashboard.pijarai.id) needs a
    // window where both hosts are accepted: the API can be healthy and the new
    // env applied while DNS for the new host is still propagating. Only exact
    // origins listed here are accepted; never a prefix or suffix match.
    const legacy = this.config.get<string>('STAFF_CONSOLE_LEGACY_ORIGIN');
    const allowed = [trusted, ...(legacy ? [legacy] : [])].filter((value) => value.startsWith('https://'));
    if (!allowed.includes(origin ?? '')) throw new ForbiddenException('Untrusted console origin');
  }

  async login(email: string, password: string, ip = 'unknown') {
    const normalizedEmail = email.trim().toLowerCase();
    // Per-account lockout keyed by normalized email plus IP. The limiter keeps a
    // conservative in-process fallback, so a Redis outage does not silently
    // remove brute-force protection from the staff money console.
    const lock = await this.limiter.checkStaff(normalizedEmail, ip);
    if (lock.locked) {
      this.metrics?.recordStaffAuth("lockout", "failure");
      throw new UnauthorizedException('Invalid credentials');
    }
    const staff = await this.db.staffAccount.findUnique({where:{email:normalizedEmail}});
    if (!staff?.enabled || !await this.passwords.verifyPassword(staff.passwordHash,password)) {
      const state = await this.limiter.recordStaffFailure(normalizedEmail, ip);
      this.metrics?.recordStaffAuth(state.locked ? "lockout" : "login", "failure");
      await this.audit({actorType:'ADMIN',action:'STAFF_LOGIN_FAILED',entity:'StaffAccount',entityId:staff?.id,ip,after:{email:normalizedEmail}});
      throw new UnauthorizedException('Invalid credentials');
    }
    await this.limiter.recordStaffSuccess(normalizedEmail, ip);
    const token = randomBytes(32).toString('base64url');
    await this.db.staffSession.create({data:{staffId:staff.id,tokenHash:digest(token),expiresAt:new Date(Date.now()+ttl*1000)}});
    this.metrics?.recordStaffAuth("login", "success");
    await this.audit({actorType:'ADMIN',actorId:staff.id,action:'STAFF_LOGIN_SUCCESS',entity:'StaffAccount',entityId:staff.id,ip});
    return {user:identity(staff),cookie:cookie(token,ttl)};
  }

  private tokenHash(header?: string) {
    const matches = (header ?? '').split(';').map(x=>x.trim()).filter(x=>x.startsWith(cookieName+'='));
    const token = matches[0]?.slice(cookieName.length+1);
    if (matches.length !== 1 || !token || !/^[\w-]{43}$/.test(token)) throw new UnauthorizedException();
    return digest(token);
  }

  async authenticate(header?: string) {
    const session = await this.db.staffSession.findUnique({where:{tokenHash:this.tokenHash(header)},include:{staff:true}});
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now() || !session.staff.enabled) throw new UnauthorizedException();
    return identity(session.staff);
  }

  async logout(header?: string) {
    let staffId: string | undefined;
    try {
      const tokenHash = this.tokenHash(header);
      const session = await this.db.staffSession.findUnique({where:{tokenHash},select:{staffId:true}});
      staffId = session?.staffId;
      await this.db.staffSession.updateMany({where:{tokenHash,revokedAt:null},data:{revokedAt:new Date()}});
    } catch {
      // An invalid or missing cookie still gets cleared; logout stays idempotent.
    }
    if (staffId) await this.audit({actorType:'ADMIN',actorId:staffId,action:'STAFF_LOGOUT',entity:'StaffSession'});
    if (staffId) this.metrics?.recordStaffAuth("logout", "success");
    return cookie('',0);
  }

  /** Active sessions for the signed-in staff, newest first. Hashes are never returned. */
  async listSessions(header?: string) {
    const current = await this.db.staffSession.findUnique({where:{tokenHash:this.tokenHash(header)},include:{staff:true}});
    if (!current || current.revokedAt || current.expiresAt.getTime() <= Date.now() || !current.staff.enabled) throw new UnauthorizedException();
    const sessions = await this.db.staffSession.findMany({
      where:{staffId:current.staffId,revokedAt:null,expiresAt:{gt:new Date()}},
      orderBy:{createdAt:'desc'},
      select:{tokenHash:true,createdAt:true,expiresAt:true},
    });
    return sessions.map((s) => ({
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      current: s.tokenHash === current.tokenHash,
    }));
  }

  /** Revoke every other session, e.g. after a password rotation. */
  async revokeOtherSessions(staffId: string, header?: string) {
    const currentHash = this.tokenHash(header);
    const result = await this.db.staffSession.updateMany({where:{staffId,tokenHash:{not:currentHash},revokedAt:null},data:{revokedAt:new Date()}});
    this.metrics?.recordStaffAuth("revoke", "success");
    await this.audit({actorType:'ADMIN',actorId:staffId,action:'STAFF_SESSIONS_REVOKED',entity:'StaffSession',after:{revoked:result.count}});
    return {revoked: result.count};
  }

  /** Revoke every session including the current one, forcing a fresh login. */
  async revokeAllSessions(staffId: string) {
    const result = await this.db.staffSession.updateMany({where:{staffId,revokedAt:null},data:{revokedAt:new Date()}});
    this.metrics?.recordStaffAuth("revoke", "success");
    await this.audit({actorType:'ADMIN',actorId:staffId,action:'STAFF_SESSIONS_REVOKED_ALL',entity:'StaffSession',after:{revoked:result.count}});
    return {revoked: result.count};
  }

  async cleanupExpiredSessions() {
    return this.db.staffSession.deleteMany({where:{expiresAt:{lt:new Date()}}});
  }

  private readonly logger = new Logger(StaffService.name);

  private async audit(entry: {
    actorType: 'ADMIN' | 'SYSTEM' | 'CUSTOMER';
    actorId?: string;
    action: string;
    entity: string;
    entityId?: string;
    ip?: string;
    after?: unknown;
  }) {
    // Best-effort: a failed audit write must not change an auth decision that
    // has already been made. Unlike the fail-closed AuditService path, this one
    // is wired into login/logout, so it logs the failure instead of swallowing
    // it silently — a vanished staff audit row must still leave a trace.
    try {
      await this.db.auditLog.create({
        data: {
          actorType: entry.actorType,
          actorId: entry.actorId,
          action: entry.action,
          entity: entry.entity,
          entityId: entry.entityId,
          ip: entry.ip,
          after: (entry.after ?? undefined) as object | undefined,
        },
      });
    } catch (error) {
      this.logger.error(`Staff audit write failed (${entry.action}): ${(error as Error).message}`);
    }
  }
}
