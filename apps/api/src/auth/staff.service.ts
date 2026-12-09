import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CustomerRole, CustomerStatus } from '@pijarai/types';
import { randomBytes, createHash } from 'node:crypto';
import { PrismaService } from '../prisma';
import { AuthService } from './auth.service';

const cookieName = '__Host-pijar_staff';
const ttl = 8 * 3600;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const cookie = (token: string, age: number) => `${cookieName}=${token}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
const identity = ({id,email,name}: {id:string;email:string;name:string}) => ({id,email,name,role:CustomerRole.ADMIN,status:CustomerStatus.ACTIVE});

@Injectable()
export class StaffService {
  constructor(private readonly db: PrismaService, private readonly config: ConfigService, private readonly passwords: AuthService) {}

  requireOrigin(origin?: string) {
    const trusted = this.config.get<string>('STAFF_CONSOLE_ORIGIN');
    if (!trusted || !trusted.startsWith('https://') || origin !== trusted) throw new ForbiddenException('Untrusted console origin');
  }

  async login(email: string, password: string) {
    const staff = await this.db.staffAccount.findUnique({where:{email:email.trim().toLowerCase()}});
    if (!staff?.enabled || !await this.passwords.verifyPassword(staff.passwordHash,password)) throw new UnauthorizedException('Invalid credentials');
    const token = randomBytes(32).toString('base64url');
    await this.db.staffSession.create({data:{staffId:staff.id,tokenHash:digest(token),expiresAt:new Date(Date.now()+ttl*1000)}});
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
    await this.db.staffSession.updateMany({where:{tokenHash:this.tokenHash(header),revokedAt:null},data:{revokedAt:new Date()}});
    return cookie('',0);
  }
}
