import type { IncomingHttpHeaders } from "node:http";
import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { AuthService, type SessionPrincipal } from "./auth.service.js";

interface SessionRequest {
  readonly headers: IncomingHttpHeaders;
  session?: SessionPrincipal;
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const token = request.headers.authorization?.match(/^Bearer ([\w-]{43})$/i)?.[1];
    const session = token === undefined ? undefined : await this.auth.findSession(token);
    if (session === undefined) throw new UnauthorizedException("Sessão inválida ou expirada.");
    request.session = session;
    return true;
  }
}

export const CurrentSession = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const { session } = context.switchToHttp().getRequest<SessionRequest>();
  if (session === undefined) throw new UnauthorizedException("Sessão inválida ou expirada.");
  return session;
});
