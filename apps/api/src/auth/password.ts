import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { HttpException, HttpStatus } from "@nestjs/common";

const parameters = { memory: 65_536, passes: 3, parallelism: 4, tagLength: 32 };
const format = "$argon2id$v=19$m=65536,t=3,p=4$";
const derive = promisify(argon2);
const dummySalt = Buffer.alloc(16);
const dummyTag = Buffer.alloc(parameters.tagLength);
let pending = 0;

async function derivePassword(password: string, nonce: Buffer): Promise<Buffer> {
  if (pending >= 4) {
    throw new HttpException("Autenticação temporariamente ocupada.", HttpStatus.TOO_MANY_REQUESTS);
  }
  pending += 1;
  try {
    return await derive("argon2id", { ...parameters, message: password, nonce });
  } finally {
    pending -= 1;
  }
}

function encode(bytes: Buffer): string {
  return bytes.toString("base64").replace(/=+$/, "");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const tag = await derivePassword(password, salt);
  return `${format}${encode(salt)}$${encode(tag)}`;
}

export async function verifyPassword(password: string, hash: string | undefined): Promise<boolean> {
  const [encodedSalt, encodedTag] = hash?.startsWith(format) ? hash.slice(format.length).split("$") : [];
  const salt = Buffer.from(encodedSalt ?? "", "base64");
  const tag = Buffer.from(encodedTag ?? "", "base64");
  const valid = salt.length === 16 && tag.length === parameters.tagLength &&
    hash === `${format}${encode(salt)}$${encode(tag)}`;
  // Unknown accounts still spend the same amount of time in the password derivation.
  const derived = await derivePassword(password, valid ? salt : dummySalt);
  return timingSafeEqual(derived, valid ? tag : dummyTag) && valid;
}
