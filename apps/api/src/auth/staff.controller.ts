import { Body, Controller, Get, Headers, HttpCode, Post, Res, UseGuards } from '@nestjs/common';
import { IsEmail, IsString, MaxLength } from 'class-validator';
import type { FastifyReply } from 'fastify';
import { CustomerRole, type AuthUser } from '@pijarai/types';
import { RateLimit, RateLimitGuard } from '../common/rate-limit.guard';
import { CurrentUser, Public, Roles } from './auth.guard';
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
  async login(@Body() body: StaffLogin, @Headers('origin') origin: string, @Res({passthrough:true}) reply: FastifyReply) {
    this.staff.requireOrigin(origin);
    const result = await this.staff.login(body.email,body.password);
    reply.header('Set-Cookie',result.cookie).header('Cache-Control','no-store');
    return result.user;
  }

  @Get('me') @Roles(CustomerRole.ADMIN)
  me(@CurrentUser() user: AuthUser) { return user; }

  @Post('logout') @HttpCode(200) @Roles(CustomerRole.ADMIN)
  async logout(@Headers('cookie') header:string,@Res({passthrough:true}) reply:FastifyReply) {
    reply.header('Set-Cookie',await this.staff.logout(header));
    return {ok:true};
  }
}
