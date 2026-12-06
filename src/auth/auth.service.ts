import { SESSION_TTL_MS } from "./session-cookie";
import { randomUUID } from "node:crypto";
import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  NotFoundException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
import { RegisterDto, LoginDto } from "./dto/auth.dto";

@Injectable()
export class AuthService {
  private readonly dummyHash = bcrypt.hashSync("invalid-account-password", 12);
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    if (Buffer.byteLength(dto.password, "utf8") > 72)
      throw new BadRequestException("Password must fit within 72 UTF-8 bytes.");
    const existingUser = await this.prisma.user.findFirst({
      where: { email: { equals: dto.email, mode: "insensitive" } },
    });

    if (existingUser) {
      throw new BadRequestException("Email already registered.");
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        role: "MEMBER",
        status: "PENDING",
        profile: {
          create: {
            fullName: dto.fullName,
            batchYear: dto.batchYear,
            rollNumber: dto.rollNumber,
            phone: dto.phone,
            occupation: dto.occupation,
            organization: dto.organization,
            verifiedAlumni: false,
          },
        },
      },
      include: { profile: true },
    });

    return {
      message: "Registration successful. Account is pending Admin approval.",
      user: {
        id: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role,
        status: user.status,
        profile: user.profile,
      },
    };
  }

  async login(dto: LoginDto) {
    let user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { profile: true },
    });
    // Preserve access for accounts created before email normalization was introduced.
    if (!user)
      user = await this.prisma.user.findFirst({
        where: { email: { equals: dto.email, mode: "insensitive" } },
        include: { profile: true },
      });

    const isMatch = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? this.dummyHash,
    );
    if (
      !user ||
      !isMatch ||
      Buffer.byteLength(dto.password, "utf8") > 72 ||
      ["SUSPENDED", "REJECTED"].includes(user.status)
    ) {
      throw new UnauthorizedException("Invalid email or password.");
    }

    const sessionId = randomUUID();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const token = await this.jwtService.signAsync({
      userId: user.id,
      sessionId,
    });
    await this.prisma.session.create({
      data: { id: sessionId, userId: user.id, expiresAt },
    });

    return {
      message: "Login successful.",
      token,
      user: {
        id: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role,
        status: user.status,
        profile: user.profile,
      },
    };
  }

  async logout(token?: string) {
    if (!token) return;
    let payload: { sessionId?: string; userId?: string };
    try {
      payload = await this.jwtService.verifyAsync(token, {
        ignoreExpiration: true,
      });
    } catch {
      return;
    }
    if (
      typeof payload.sessionId === "string" &&
      typeof payload.userId === "string"
    ) {
      await this.prisma.session.deleteMany({
        where: { id: payload.sessionId, userId: payload.userId },
      });
    }
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!user) {
      throw new NotFoundException("User not found.");
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        status: user.status,
        profile: user.profile,
      },
    };
  }
}
