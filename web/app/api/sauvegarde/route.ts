import { acces } from "../../admin/_lib/acces";
import { repondre } from "../../admin/_lib/sauvegarde";

/** Lue chaque mois par backend/appscript/Code.gs, qui range la copie dans le Drive du créateur. */
export async function GET(demande: Request) {
  return repondre(demande, process.env.SAUVEGARDE_CLE, acces().pool);
}
