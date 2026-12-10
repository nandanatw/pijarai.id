import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
  UnauthorizedException,
  SetMetadata,
  createParamDecorator,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { CustomerRole, type AuthUser } from "@pijarai/types";
import { AuthService } from "./auth.service";
import { StaffService } from './staff.service';
import { MetricsService } from "../metrics/metrics.service";

export const IS_PUBLIC_KEY = "isPublic";
export const Public = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = "roles";
export const Roles = (...roles: CustomerRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);

export const PERMISSION_KEY = "staffPermission";
/** Sentinel: the route only needs an authenticated staff session, no permission. */
export const ANY_STAFF_PERMISSION = "@authenticated-staff";
/**
 * Least-privilege gate for staff routes. The bootstrap "owner" bypasses it;
 * every other staff account needs the explicit permission. Class-level and
 * method-level metadata are both required, so a controller can require a base
 * permission while a sensitive handler adds a second one (e.g. refund).
 *
 * The admin branch of the guard is default-deny: an admin route with no
 * permission metadata is rejected. Use `AnyStaff()` for the rare staff-only
 * route that must work for every authenticated staff account.
 */
export const RequirePermission = (permission: string): MethodDecorator & ClassDecorator =>
  SetMetadata(PERMISSION_KEY, permission);

/** Mark a staff route as requiring only an authenticated staff session. */
export const AnyStaff = (): MethodDecorator & ClassDecorator =>
  SetMetadata(PERMISSION_KEY, ANY_STAFF_PERMISSION);

export function hasStaffPermission(user: AuthUser, permission: string): boolean {
  if (user.staffRole === "owner") return true;
  return (user.permissions ?? []).includes(permission);
}

/**
 * Single denial path: increment the monitoring counter, then throw. Used by the
 * guard and by inline conditional checks so every 403 is counted identically.
 */
export function denyStaffPermission(metrics?: MetricsService): never {
  metrics?.recordStaffDenied("permission");
  throw new ForbiddenException("Missing staff permission");
}

function permissionsOf(value: string | string[] | undefined): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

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
    @Optional() private readonly metrics?: MetricsService,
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
      if (!['GET','HEAD','OPTIONS'].includes(request.method) || request.headers.origin !== undefined) {
        try {
          this.staff.requireOrigin(request.headers.origin);
        } catch (error) {
          this.metrics?.recordStaffDenied("origin");
          throw error;
        }
      }
      request.user = await this.staff.authenticate(request.headers.cookie);
      const requiredPermissions = [
        ...permissionsOf(Reflect.getMetadata(PERMISSION_KEY, context.getClass()) as string | string[] | undefined),
        ...permissionsOf(Reflect.getMetadata(PERMISSION_KEY, context.getHandler()) as string | string[] | undefined),
      ];
      // Default-deny: an admin route with no permission metadata is a wiring
      // mistake and must not fall through to "any staff account allowed".
      if (requiredPermissions.length === 0) denyStaffPermission(this.metrics);
      if (
        !requiredPermissions.includes(ANY_STAFF_PERMISSION) &&
        requiredPermissions.some((permission) => !hasStaffPermission(request.user!, permission))
      ) {
        denyStaffPermission(this.metrics);
      }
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
