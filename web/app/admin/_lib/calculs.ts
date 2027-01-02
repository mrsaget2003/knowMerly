/** Ce que le tableau de bord affiche, sans base ni navigateur. */

export type Ton = "bon" | "alerte" | "neutre";
export type Point = { nom: string; ton: Ton; texte: string };
export type Statut = { whatsapp?: string; library?: boolean; timezone?: string; paused?: boolean; models?: string[]; debounce_seconds?: number; max_file_mb?: number; web_search?: boolean; web_search_daily?: number };
export type Etat = {
  statut: Statut | null;
  /** Le dernier signe de vie du serveur. */
  vu: Date | null;
  activite: Date | null;
  livres: { kind: string; le: Date } | null;
  gemini: { reussi: Date | null; rate: Date | null };
};

/** Le serveur écrit toutes les 30 s : au bout de trois oublis, il est arrêté. */
const SILENCE = 100_000;
export const ZONE = "America/Port-au-Prince";
export const MAX_SECOURS = 3;
/** La même limite que MAX_DAILY_SEARCHES dans src/settings.rs. */
export const MAX_RECHERCHES = 1000;

export const nombre = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
export const heure = (date: Date, zone = ZONE) => new Intl.DateTimeFormat("fr-FR", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(date);
export const jour = (date: Date, zone = ZONE) => new Intl.DateTimeFormat("fr-FR", { timeZone: zone, weekday: "long", day: "numeric", month: "long" }).format(date);

export function ilya(date: Date, maintenant: Date) {
  const minutes = Math.floor((maintenant.getTime() - date.getTime()) / 60000);
  const dire = (n: number, mot: string) => `il y a ${n} ${mot}${n > 1 ? "s" : ""}`;
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return dire(minutes, "minute");
  if (minutes < 48 * 60) return dire(Math.floor(minutes / 60), "heure");
  return dire(Math.floor(minutes / 1440), "jour");
}

const WHATSAPP: Record<string, [Ton, string, string]> = {
  WORKING: ["bon", "Connecté", ""],
  STARTING: ["neutre", "Démarre", "WhatsApp démarre"],
  SCAN_QR_CODE: ["alerte", "Demande de scanner le code, dans le tableau de bord de WAHA", "WhatsApp demande de scanner le code"],
  STOPPED: ["alerte", "Arrêté : démarrer la session dans WAHA", "WhatsApp est arrêté"],
  FAILED: ["alerte", "En échec : redémarrer la session dans WAHA", "WhatsApp est en échec"],
  UNREACHABLE: ["alerte", "WAHA ne répond pas", "WhatsApp ne répond pas"],
};

/** Une phrase pour l'ensemble : la panne la plus grave d'abord. Un serveur arrêté ne laisse passer aucun vieil état pour vrai. */
export function verdict({ statut, vu, livres, gemini }: Etat, maintenant: Date): { phrase: string; ton: Ton; points: Point[]; arrete: boolean } {
  const base: Point = { nom: "Base de données", ton: "bon", texte: "Répond" };
  if (!statut || !vu || maintenant.getTime() - vu.getTime() > SILENCE) {
    const inconnu = (nom: string): Point => ({ nom, ton: "neutre", texte: "Inconnu tant que le serveur ne répond pas" });
    return {
      phrase: vu ? "Le serveur de Merly ne répond plus" : "Le serveur de Merly n’a pas encore démarré",
      ton: "alerte",
      arrete: true,
      points: [inconnu("WhatsApp"), base, inconnu("Bibliothèque"), inconnu("Gemini")],
    };
  }
  const [ton, texte, panne] = WHATSAPP[statut.whatsapp ?? ""] ?? ["alerte", "État inconnu", "L’état de WhatsApp est inconnu"];
  const drive: Point & { panne: string } = !statut.library
    ? { nom: "Bibliothèque", ton: "neutre", texte: "Pas configurée : Merly répond sans livres", panne: "" }
    : livres?.kind === "library_error"
      ? { nom: "Bibliothèque", ton: "alerte", texte: `Drive a refusé ${ilya(livres.le, maintenant)}`, panne: "La bibliothèque ne se synchronise pas" }
      : { nom: "Bibliothèque", ton: livres ? "bon" : "neutre", texte: livres ? `À jour ${ilya(livres.le, maintenant)}` : "Première synchronisation en cours", panne: "" };
  const { reussi, rate } = gemini;
  const enPanne = rate && (!reussi || rate > reussi);
  const ia: Point = enPanne
    ? { nom: "Gemini", ton: "alerte", texte: `Dernier échec ${ilya(rate, maintenant)}` }
    : { nom: "Gemini", ton: reussi ? "bon" : "neutre", texte: reussi ? `A répondu ${ilya(reussi, maintenant)}` : "Pas encore de données" };
  const pannes = [panne, statut.paused ? "Merly est en pause" : "", enPanne ? "Gemini a raté sa dernière réponse" : "", drive.panne].filter(Boolean);
  return {
    phrase: pannes[0] ?? "Tout fonctionne",
    ton: pannes.length ? "alerte" : "bon",
    arrete: false,
    points: [{ nom: "WhatsApp", ton, texte }, base, { nom: drive.nom, ton: drive.ton, texte: drive.texte }, ia],
  };
}

/** Le budget est fixé par l'administrateur : ce n'est pas le quota de Google. */
export function budget(tokens: number, limite: number | null) {
  if (!limite) return null;
  return { reste: Math.max(0, limite - tokens), part: Math.min(100, Math.round((tokens / limite) * 100)), depasse: tokens > limite };
}

/** Les seuls montrés. Avec deux personnes, une détresse, un accord ou l'heure d'un message désigneraient quelqu'un. */
const EVENEMENTS: Record<string, [string, Ton]> = {
  llm_error: ["Gemini n’a pas répondu", "alerte"],
  quota_reached: ["Quota Gemini atteint", "alerte"],
  library_synced: ["Bibliothèque à jour", "bon"],
  library_error: ["Bibliothèque non synchronisée", "alerte"],
  waha_status: ["WhatsApp a changé d’état", "neutre"],
  book_sent: ["Livre envoyé", "neutre"],
  summary_created: ["Résumé écrit", "neutre"],
  summary_cached: ["Résumé déjà prêt", "neutre"],
  message_ignored: ["Message ignoré", "neutre"],
};
export const TYPES = Object.entries(EVENEMENTS).map(([kind, [titre]]) => [kind, titre] as const);

const IGNORES: Record<string, string> = { not_allowed: "personne absente de ALLOWED_CHAT_IDS", group: "groupe, statut ou chaîne" };

/** Seuls les détails connus s'affichent : un champ imprévu pourrait contenir un message ou un numéro. */
export function evenement(kind: string, meta: Record<string, unknown>): { titre: string; detail: string; ton: Ton } {
  const connu = Object.hasOwn(EVENEMENTS, kind) ? EVENEMENTS[kind] : null;
  if (!connu) return { titre: kind, detail: "", ton: "neutre" };
  const texte = (v: unknown) => (typeof v === "string" ? v : "");
  const code = typeof meta.status === "number" ? `code ${meta.status}` : "";
  const detail =
    kind === "library_synced" && typeof meta.books === "number"
      ? `${nombre(meta.books)} livre${meta.books > 1 ? "s" : ""}`
      : kind === "waha_status"
        ? (WHATSAPP[texte(meta.status)]?.[1] ?? "")
        : kind === "message_ignored"
          ? (IGNORES[texte(meta.reason)] ?? "")
          : [texte(meta.model), code].filter(Boolean).join(", ");
  const ton = kind === "waha_status" ? WHATSAPP[texte(meta.status)]?.[0] : undefined;
  return { titre: connu[0], detail, ton: ton ?? connu[1] };
}

export type Champ = "modele" | "secours" | "attente" | "taille" | "budget" | "quota";
export type Reglages = { models: string[]; debounce_seconds: number; max_file_mb: number; daily_tokens: number | null; web_search_daily: number | null };

/** Les mêmes limites que src/settings.rs : au-delà, le serveur ignorerait la valeur. */
export function lireReglages(formulaire: FormData): { erreurs: Partial<Record<Champ, string>>; valeurs: Reglages | null } {
  const texte = (nom: Champ) => String(formulaire.get(nom) ?? "").trim();
  const entier = (nom: Champ) => (/^\d{1,12}$/.test(texte(nom).replace(/\s/g, "")) ? Number(texte(nom).replace(/\s/g, "")) : NaN);
  const estModele = (nom: string) => /^[a-zA-Z0-9.-]{1,60}$/.test(nom);
  const erreurs: Partial<Record<Champ, string>> = {};
  const modele = texte("modele");
  const secours = texte("secours").split(",").map((m) => m.trim()).filter(Boolean);
  const [attente, taille, limite, quota] = [entier("attente"), entier("taille"), entier("budget"), entier("quota")];
  if (!estModele(modele)) erreurs.modele = "Écrivez un seul nom de modèle, comme gemini-3.5-flash-lite.";
  if (!secours.every(estModele) || secours.length > MAX_SECOURS) erreurs.secours = `${MAX_SECOURS} modèles au plus, séparés par des virgules.`;
  if (!(attente >= 0 && attente <= 60)) erreurs.attente = "Un nombre entier de 0 à 60.";
  if (!(taille >= 1 && taille <= 100)) erreurs.taille = "Un nombre entier de 1 à 100.";
  if (texte("budget") && !(limite >= 1)) erreurs.budget = "Un nombre entier, ou rien pour ne pas fixer de budget.";
  if (texte("quota") && !(quota >= 1 && quota <= MAX_RECHERCHES)) erreurs.quota = `Un nombre entier de 1 à ${MAX_RECHERCHES}, ou rien pour la valeur du serveur.`;
  if (Object.keys(erreurs).length) return { erreurs, valeurs: null };
  return { erreurs, valeurs: { models: [modele, ...secours], debounce_seconds: attente, max_file_mb: taille, daily_tokens: texte("budget") ? limite : null, web_search_daily: texte("quota") ? quota : null } };
}

export type Personne = { prenom: string; numero: string };

/** Un numéro à autoriser : prénom, puis numéro avec l'indicatif, chiffres seulement. */
export function lireNumero(formulaire: Pick<FormData, "get">): { valeurs?: Personne; erreurs?: Partial<Record<keyof Personne, string>> } {
  const prenom = String(formulaire.get("prenom") ?? "").trim();
  const numero = String(formulaire.get("numero") ?? "").replace(/[\s+().-]/g, "");
  const erreurs: Partial<Record<keyof Personne, string>> = {};
  if (!prenom || prenom.length > 40) erreurs.prenom = "Un prénom de 40 caractères au plus.";
  if (!/^\d{10,15}$/.test(numero)) erreurs.numero = "Avec l’indicatif du pays, par exemple +509 34 56 78 90.";
  return Object.keys(erreurs).length ? { erreurs } : { valeurs: { prenom, numero } };
}
