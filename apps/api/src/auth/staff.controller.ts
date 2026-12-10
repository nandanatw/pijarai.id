import { Body, Controller, Get, Headers, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { IsEmail, IsString, MaxLength } from 'class-validator';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { CustomerRole, type AuthUser } from '@pijarai/types';
import { RateLimit, RateLimitGuard } from '../common/rate-limit.guard';
import { AnyStaff, CurrentUser, Public, Roles } from './auth.guard';
import { StaffService } from './staff.service';

class StaffLogin {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MaxLength(512) password!: string;
}

@Controller('staff/auth')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Public() @Post('login') @HttpCode(200)
  @UseGuards(RateLimitGuard) @RateLimit({scope:'ip',limit:8,windowSeconds:60})
  async login(@Body() body: StaffLogin, @Headers('origin') origin: string, @Req() request: FastifyRequest, @Res({passthrough:true}) reply: FastifyReply) {
    this.staff.requireOrigin(origin);
    const result = await this.staff.login(body.email,body.password,request.ip || 'unknown');
    reply.header('Set-Cookie',result.cookie).header('Cache-Control','no-store');
    return result.user;
  }

  @Get('me') @Roles(CustomerRole.ADMIN) @AnyStaff()
  me(@CurrentUser() user: AuthUser) { return user; }

  @Get('sessions') @Roles(CustomerRole.ADMIN) @AnyStaff()
  sessions(@Headers('cookie') header:string) { return this.staff.listSessions(header); }

  @Post('sessions/revoke-others') @HttpCode(200) @Roles(CustomerRole.ADMIN) @AnyStaff()
  async revokeOthers(@CurrentUser() user: AuthUser, @Headers('cookie') header:string) {
    return this.staff.revokeOtherSessions(user.id,header);
  }

  @Post('sessions/revoke-all') @HttpCode(200) @Roles(CustomerRole.ADMIN) @AnyStaff()
  async revokeAll(@CurrentUser() user: AuthUser, @Res({passthrough:true}) reply: FastifyReply) {
    const result = await this.staff.revokeAllSessions(user.id);
    reply.header('Set-Cookie',await this.staff.logout());
    return result;
  }

  @Post('logout') @HttpCode(200) @Roles(CustomerRole.ADMIN) @AnyStaff()
  async logout(@Headers('cookie') header:string,@Res({passthrough:true}) reply:FastifyReply) {
    reply.header('Set-Cookie',await this.staff.logout(header));
    return {ok:true};
  }
}