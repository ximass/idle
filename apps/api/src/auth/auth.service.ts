import { createHash, randomBytes } from "node:crypto";
import { ConflictException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { DatabaseService } from "../db/database.service.js";
import { accounts, accountSessions } from "../db/schema.js";
import { hashPassword, verifyPassword } from "./password.js";

interface Credentials {
  readonly email: string;
  readonly password: string;
}

const accountFields = { id: accounts.id, email: accounts.email, createdAt: accounts.createdAt };

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class AuthService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async register({ email, password }: Credentials) {
    const passwordHash = await hashPassword(password);
    const [account] = await this.database.db.insert(accounts).values({ email, passwordHash })
      .onConflictDoNothing({ target: accounts.email }).returning(accountFields);
    if (account === undefined) throw new ConflictException("E-mail já cadastrado.");
    return account;
  }

  async login({ email, password }: Credentials) {
    const [account] = await this.database.db.select({
      id: accounts.id,
      passwordHash: accounts.passwordHash,
    }).from(accounts).where(eq(accounts.email, email));

    const verified = await verifyPassword(password, account?.passwordHash);
    if (!verified || account === undefined) throw new UnauthorizedException("Credenciais inválidas.");

    const accessToken = randomBytes(32).toString("base64url");
    const [session] = await this.database.db.insert(accountSessions).values({
      accountId: account.id,
      tokenHash: hashToken(accessToken),
      expiresAt: sql`now() + interval '24 hours'`,
    }).returning({ expiresAt: accountSessions.expiresAt });
    if (session === undefined) throw new Error("Falha ao criar sessão.");
    return { accessToken, tokenType: "Bearer", expiresAt: session.expiresAt };
  }

  async findSession(token: string) {
    const [session] = await this.database.db.select({
      id: accountSessions.id,
      account: accountFields,
    }).from(accountSessions).innerJoin(accounts, eq(accountSessions.accountId, accounts.id))
      .where(and(
        eq(accountSessions.tokenHash, hashToken(token)),
        gt(accountSessions.expiresAt, sql`now()`),
        isNull(accountSessions.revokedAt),
      ));
    return session;
  }

  async logout(session: SessionPrincipal): Promise<void> {
    await this.database.db.update(accountSessions).set({ revokedAt: sql`now()` })
      .where(and(eq(accountSessions.id, session.id), isNull(accountSessions.revokedAt)));
  }
}

export type SessionPrincipal = NonNullable<Awaited<ReturnType<AuthService["findSession"]>>>;
