import help from "../data/aide/help.json";

export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://knowmerly.netlify.app";
export const contactEmail = "knowmerly@gmail.com";
/** Le lien e-mail du pied de page. */
export const aideEmail = "mrsaget2003.dev@gmail.com";
export const aideLien = `mailto:${aideEmail}?subject=${encodeURIComponent("Merly | Aide ou Accès")}`;
export const sourceUrl = "https://github.com/mrsaget2003/knowMerly";
export const portfolioUrl = "https://mrsaget2003.netlify.app";
/** Backend Apps Script (backend/appscript). Vide : le site passe par l'e-mail et ne mesure rien. */
export const appscriptUrl = process.env.NEXT_PUBLIC_APPSCRIPT_URL ?? "";
export const hasBackend = appscriptUrl !== "";
/** Clé publique de Cloudflare Turnstile, contrôle anti-robot du formulaire d'accès. Vide : pas de contrôle. */
export const turnstileCle = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
/** Numéros d'aide, tous en Haïti : data/aide/help.json. Un numéro non vérifié n'est jamais montré. */
export const helpMessage = help.message;
/** Espaces insécables : un numéro ne se coupe jamais en deux lignes. */
export const helpNumbers = help.numeros.filter((n) => n.verifie).map(({ nom, tel }) => ({ nom, tel, affiche: tel.replaceAll(" ", "\u00a0"), href: `tel:${tel.replaceAll(" ", "")}` }));

const number = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "").replace(/\D/g, "");
/** Sans numéro, le bouton ouvre la demande d'accès (Acces.tsx). */
export const whatsappUrl = number ? `https://wa.me/${number}?text=${encodeURIComponent("Bonjour Merly")}` : "#acces";

export const mailto = (subject: string, body = "") =>
  `mailto:${contactEmail}?subject=${encodeURIComponent(subject)}${body && `&body=${encodeURIComponent(body)}`}`;

/** Espaces insécables de la typographie française. */
export const fr = (text: string) => text.replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
