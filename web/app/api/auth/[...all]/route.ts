import { acces } from "../../../admin/_lib/acces";

/** Better Auth offre beaucoup d'adresses. Le tableau de bord n'en utilise que deux. */
const OUVERTES = ["/api/auth/sign-in/email", "/api/auth/sign-out"];

export async function POST(demande: Request) {
  const { auth } = acces();
  if (!auth || !OUVERTES.includes(new URL(demande.url).pathname)) return new Response(null, { status: 404 });
  return auth.handler(demande);
}
