import { icons } from "./icons.data";

export type IconName = keyof typeof icons;

/** Icône Solar duotone. Inactive par défaut ; `active` prend la version pleine ; `live` passe à la pleine au survol du lien ou du bouton. */
export function Icon({ name, size = 22, active = false, live = false }: { name: IconName; size?: number; active?: boolean; live?: boolean }) {
  const [line, bold] = icons[name];
  const html = live ? `<g class="icon-line">${line}</g><g class="icon-bold">${bold}</g>` : active ? bold : line;
  return <svg className={live ? "icon icon-live" : "icon"} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
}
