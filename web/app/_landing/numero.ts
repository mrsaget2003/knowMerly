/** Un numéro écrit comme on veut, rendu avec son indicatif. "" si vide, null s'il manque l'indicatif. */
export function numero(texte: string): string | null {
  const brut = texte.replace(/[^\d+]/g, "").replace(/^00/, "+");
  if (!texte.trim()) return "";
  // En Haïti, un numéro s'écrit souvent avec ses 8 chiffres seulement.
  const complet = /^\d{8}$/.test(brut) ? `+509${brut}` : /^509\d{8}$/.test(brut) ? `+${brut}` : brut;
  return /^\+[1-9]\d{7,14}$/.test(complet) ? complet.replace(/^(\+509)(\d{4})(\d{4})$/, "$1 $2 $3") : null;
}
