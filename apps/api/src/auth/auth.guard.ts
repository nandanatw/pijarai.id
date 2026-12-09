import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  SetMetadata,
  createParamDecorator,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { CustomerRole, type AuthUser } from "@pijarai/types";
import { AuthService } from "./auth.service";
import { StaffService } from './staff.service';

export const IS_PUBLIC_KEY = "isPublic";
export const Public = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = "roles";
export const Roles = (...roles: CustomerRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const request = ctx.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!request.user) throw new UnauthorizedException();
    return request.user;
  },
);

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
    private readonly staff: StaffService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      method: string;
      user?: AuthUser;
    }>();
    const requiredRoles = this.reflector.getAllAndOverride<CustomerRole[]>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (requiredRoles?.includes(CustomerRole.ADMIN)) {
      // Fail closed: any state-changing admin request must carry the exact
      // trusted Origin, even when the header is absent (a captured cookie must
      // not skip the origin gate). Safe methods are only checked when they send
      // an Origin, so plain navigations still work.
      if (!['GET','HEAD','OPTIONS'].includes(request.method) || request.headers.origin !== undefined) this.staff.requireOrigin(request.headers.origin);
      request.user = await this.staff.authenticate(request.headers.cookie);
      context.switchToHttp().getResponse().header('Cache-Control','no-store');
      return true;
    }
    const header = request.headers["authorization"];
    const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException("Missing bearer token");

    request.user = await this.auth.verifyAccessToken(token);

    if (requiredRoles && requiredRoles.length > 0 && !requiredRoles.includes(request.user.role)) {
      throw new ForbiddenException("Insufficient role");
    }
    return true;
  }
}
