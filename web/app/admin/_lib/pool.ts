import { Pool } from "pg";
import { SUPABASE_CA } from "./supabase-ca.ts";

/** Supabase signe avec son propre certificat, absent de la liste de Node. */
const SUPABASE = /\.supabase\.(com|co)[:/]/;

/** Chiffré, sauf sur cet ordinateur. Chez Supabase, le certificat est vérifié. */
export function ouvrir(adresse: string, max: number) {
  const locale = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(adresse);
  return new Pool({ connectionString: adresse.trim(), max, connectionTimeoutMillis: 8000, idleTimeoutMillis: 10000, ssl: locale ? false : SUPABASE.test(adresse) ? { ca: SUPABASE_CA } : { rejectUnauthorized: false } });
}
