import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { DB, one, pool, publicFields, rows, tx } from "./db";
import { registerInput } from "./validation";
import { demoModeEnabled, activeDemoIds } from "./demo-mode";
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await derive(password, salt)).toString("hex")}`;
}
async function passwordMatches(password: string, hash: string) {
  const [salt, key] = hash.split(":");
  if (!salt || !key) return false;
  return timingSafeEqual(Buffer.from(key, "hex"), await derive(password, salt));
}
export async function session(db: DB, id: string) {
  const token = randomBytes(32).toString("hex");
  await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '7 days')", [
    digest(token),
    id,
  ]);
  return {
    token,
    user: await one(
      db,
      `SELECT ${publicFields},email,paused,preferences,notifications FROM users WHERE id=$1`,
      [id],
    ),
  };
}
export async function authenticate(header?: string) {
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new UnauthorizedException("Please sign in.");
  const s = await one(
    pool,
    `SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND NOT u.suspended`,
    [digest(token)],
  );
  if (!s)
    throw new UnauthorizedException(
      "Your session expired. Please sign in again.",
    );
  return s.id as string;
}
export async function register(body: unknown) {
  const d = registerInput.parse(body);
  const passwordHash = await hashPassword(d.password);
  return tx(async (db) => {
    if (await one(db, "SELECT 1 FROM users WHERE email=$1", [d.email]))
      throw new BadRequestException(
        "Unable to create account with these details.",
      );
    const id = randomUUID();
    await db.query(
      "INSERT INTO users(id,email,password_hash,name,birth_date,city) VALUES($1,$2,$3,$4,$5,$6)",
      [
        id,
        d.email,
        passwordHash,
        d.name || "",
        d.birthDate || null,
        d.city || "",
      ],
    );
    return session(db, id);
  });
}
export async function login(email: string, password: string) {
  const user = await one(
    pool,
    "SELECT * FROM users WHERE email=$1 AND NOT suspended",
    [email.toLowerCase()],
  );
  if (!user || !(await passwordMatches(password, user.password_hash)))
    throw new UnauthorizedException("Email or password is incorrect.");
  // A password reset or suspension may finish while scrypt is running.
  return tx(async (db) => {
    const valid = await one(
      db,
      "SELECT 1 FROM users WHERE id=$1 AND password_hash=$2 AND NOT suspended",
      [user.id, user.password_hash],
    );
    if (!valid)
      throw new UnauthorizedException("Email or password is incorrect.");
    return session(db, user.id);
  });
}
export async function demoAccounts() {
  if (!demoModeEnabled()) return [];
  return rows(
    pool,
    `SELECT ${publicFields} FROM users WHERE demo AND NOT suspended AND id=ANY($1::uuid[]) ORDER BY name LIMIT 30`,
    [activeDemoIds()],
  );
}
export async function demoLogin(id: string) {
  if (!demoModeEnabled() || !activeDemoIds().includes(id))
    throw new ForbiddenException();
  if (
    !(await one(
      pool,
      "SELECT 1 FROM users WHERE id=$1 AND demo AND NOT suspended",
      [id],
    ))
  )
    throw new ForbiddenException();
  return session(pool, id);
}
