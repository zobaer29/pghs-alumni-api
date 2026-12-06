import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ForbiddenException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Role } from "@prisma/client";
import { ROLES_KEY } from "../decorators/roles.decorator";

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    if (!user || !user.role) {
      throw new ForbiddenException("User context missing or unauthenticated.");
    }

    const hasRole =
      user.status === "APPROVED" &&
      (requiredRoles.includes(user.role) ||
        (user.role === Role.SUPER_ADMIN && requiredRoles.includes(Role.ADMIN)));
    if (!hasRole) {
      throw new ForbiddenException(
        `Access denied. Requires one of roles: ${requiredRoles.join(", ")}`,
      );
    }

    return true;
  }
}
