import { loginRequest as loginInput, registerRequest as registerInput } from "@medieval-rpg/contracts";
import { Body, Controller, Get, Header, HttpCode, Inject, Post, UseGuards } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";
import { readInput } from "../read-input.js";
import { AuthService, type SessionPrincipal } from "./auth.service.js";
import { CurrentSession, SessionGuard } from "./session.guard.js";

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
