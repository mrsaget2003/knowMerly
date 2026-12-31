import { betterAuth } from "better-auth";
import { PostgresDialect } from "kysely";
import type { Pool } from "pg";

export const PASSE_MIN = 12;

/** ADMIN_EMAILS : des adresses séparées par des virgules. */
export const adresses = (liste = "") => liste.toLowerCase().split(",").map((a) => a.trim()).filter(Boolean);

/** Une adresse et un mot de passe, sans inscription. Les comptes se créent avec scripts/admin.mjs, les tables avec migrations/0008_web_auth.sql. */
export const creerAuth = ({ pool, secret, url }: { pool: Pool; secret: string; url: string }) =>
  betterAuth({
    appName: "Merly",
    secret,
    baseURL: url,
    database: { dialect: new PostgresDialect({ pool }), type: "postgres", schemaName: "web_auth" },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: PASSE_MIN },
    session: { expiresIn: 7 * 86400 },
    // En base, car chaque instance du site a sa propre mémoire.
    rateLimit: { enabled: true, storage: "database", customRules: { "/sign-in/email": { window: 60, max: 5 } } },
    // Seul l'en-tête écrit par l'hébergeur compte : le visiteur peut inventer les autres.
    advanced: { ipAddress: { ipAddressHeaders: [process.env.VERCEL ? "x-vercel-forwarded-for" : "x-nf-client-connection-ip"] } },
    telemetry: { enabled: false },
  });

export type Auth = ReturnType<typeof creerAuth>;

/** Crée le compte, ou change son mot de passe et ferme ses sessions. Pour scripts/admin.mjs seulement. */
export async function definirMotDePasse(auth: Auth, adresse: string, passe: string) {
  if (passe.length < PASSE_MIN) throw new Error(`Le mot de passe doit avoir au moins ${PASSE_MIN} caractères.`);
  const { internalAdapter: comptes, password } = await auth.$context;
  const hash = await password.hash(passe);
  const connu = await comptes.findUserByEmail(adresse, { includeAccounts: true });
  const id = connu?.user.id ?? (await comptes.createUser({ email: adresse, name: "Administrateur", emailVerified: true }, { method: "admin" })).id;
  if (connu?.accounts.some((c) => c.providerId === "credential")) await comptes.updatePassword(id, hash);
  else await comptes.linkAccount({ userId: id, providerId: "credential", accountId: id, password: hash });
  await comptes.deleteUserSessions(id);
}
