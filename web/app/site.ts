export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://knowmerly.netlify.app";
export const contactEmail = "mrsaget2003.dev@gmail.com";
export const sourceUrl = "https://github.com/mrsaget2003/knowMerly";
export const portfolioUrl = "https://mrsaget2003.netlify.app";
/** Backend Apps Script (backend/appscript). Vide : le site passe par l'e-mail et ne mesure rien. */
export const appscriptUrl = process.env.NEXT_PUBLIC_APPSCRIPT_URL ?? "";
export const hasBackend = appscriptUrl !== "";
export const helpUrl = "https://findahelpline.com/countries/ht";

const number = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "").replace(/\D/g, "");
/** Sans numéro, le bouton ouvre la demande d'accès (Acces.tsx). */
export const whatsappUrl = number ? `https://wa.me/${number}?text=${encodeURIComponent("Bonjour Merly")}` : "#acces";

export const mailto = (subject: string, body = "") =>
  `mailto:${contactEmail}?subject=${encodeURIComponent(subject)}${body && `&body=${encodeURIComponent(body)}`}`;

/** Espaces insécables de la typographie française. */
export const fr = (text: string) => text.replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
