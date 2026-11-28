import { Body, Controller, Get, Header, HttpCode, Inject, Post, UseGuards } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";
import { z } from "zod";
import { readInput } from "../read-input.js";
import { AuthService, type SessionPrincipal } from "./auth.service.js";
import { CurrentSession, SessionGuard } from "./session.guard.js";

const password = z.string().min(1).max(256).refine((value) => value.isWellFormed())
  .transform((value) => value.normalize("NFC"))
  .refine((value) => Array.from(value).length <= 128);
const loginInput = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password,
});
const registerInput = loginInput.extend({ password: password.refine((value) => Array.from(value).length >= 15) });

@Controller("auth")
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post("register")
  @UseGuards(ThrottlerGuard)
  @Header("Cache-Control", "no-store")
  register(@Body() body: unknown) {
    return this.auth.register(readInput(registerInput, body));
  }

  @Post("login")
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Header("Cache-Control", "no-store")
  login(@Body() body: unknown) {
    return this.auth.login(readInput(loginInput, body));
  }

  @Get("me")
  @UseGuards(SessionGuard)
  @Header("Cache-Control", "no-store")
  me(@CurrentSession() session: SessionPrincipal) {
    return session.account;
  }

  @Post("logout")
  @UseGuards(SessionGuard)
  @HttpCode(204)
  logout(@CurrentSession() session: SessionPrincipal) {
    return this.auth.logout(session);
  }
}
