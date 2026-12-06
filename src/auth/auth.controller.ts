import {
  SESSION_TTL_MS,
  sessionCookieName,
  sessionCookieOptions,
} from "./session-cookie";
import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Request, Response } from "express";
import { AuthService } from "./auth.service";
import { RegisterDto, LoginDto } from "./dto/auth.dto";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { GetUser } from "./decorators/get-user.decorator";

@Controller("api/auth")
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post("register")
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post("login")
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto);

    res.cookie(sessionCookieName(), result.token, {
      ...sessionCookieOptions(),
      maxAge: SESSION_TTL_MS,
    });
    res.setHeader("Cache-Control", "no-store");
    return { message: result.message, user: result.user };
  }

  @Post("logout")
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.authService.logout(req.cookies?.[sessionCookieName()]);
    res.clearCookie(sessionCookieName(), sessionCookieOptions());
    res.clearCookie("token", { path: "/" });
    return { message: "Logged out successfully." };
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  async getMe(@GetUser("userId") userId: string) {
    return this.authService.getMe(userId);
  }
}
