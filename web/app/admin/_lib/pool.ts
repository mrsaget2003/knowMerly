import { Pool } from "pg";

/** Chiffré, sauf sur cet ordinateur. Supabase signe avec son propre certificat, absent de la liste de Node : il n'est pas vérifié. */
export function ouvrir(adresse: string, max: number) {
  const locale = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(adresse);
  return new Pool({ connectionString: adresse.trim(), max, connectionTimeoutMillis: 8000, idleTimeoutMillis: 10000, ssl: locale ? false : { rejectUnauthorized: false } });
}
