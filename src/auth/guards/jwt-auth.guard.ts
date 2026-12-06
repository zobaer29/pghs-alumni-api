import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "../../prisma/prisma.service";
import { sessionCookieName } from "../session-cookie";

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token = request.cookies?.[sessionCookieName()];
    if (!token) throw new UnauthorizedException("Authentication required.");
    let payload: { sessionId?: string; userId?: string };
    try {
      payload = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException("Invalid or expired session.");
    }
    if (
      typeof payload.userId !== "string" ||
      typeof payload.sessionId !== "string"
    )
      throw new UnauthorizedException("Invalid session.");
    // Database failures propagate as service errors rather than logging users out.
    const session = await this.prisma.session.findUnique({
      where: { id: payload.sessionId },
      include: {
        user: { select: { id: true, role: true, status: true, email: true } },
      },
    });
    if (
      !session ||
      session.userId !== payload.userId ||
      session.expiresAt <= new Date() ||
      ["SUSPENDED", "REJECTED"].includes(session.user.status)
    )
      throw new UnauthorizedException("Session is no longer active.");
    request.user = {
      userId: session.user.id,
      role: session.user.role,
      status: session.user.status,
      email: session.user.email,
    };
    return true;
  }
}
