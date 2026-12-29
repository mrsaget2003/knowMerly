export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://knowmerly.netlify.app";
export const contactEmail = "mrsaget2003.dev@gmail.com";

const number = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "").replace(/\D/g, "");
/** Sans numéro, le bouton mène à la section qui explique le pilote privé. */
export const whatsappUrl = number ? `https://wa.me/${number}?text=${encodeURIComponent("Bonjour Merly")}` : "#commencer";

/** Espaces insécables de la typographie française. */
export const fr = (text: string) => text.replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
