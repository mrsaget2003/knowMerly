/** Lancé avant l'affichage, pour éviter un changement visible de thème ou de mouvement. Écran très bas (téléphone couché) : page fixe. Le préchargeur reste sur ordinateur.
 * Netlify ajoute un saut de ligne dans <head> : React ne le reconnaît pas et redessine toute la page (erreur 418). On le retire avant. */
export const bootScript = `(()=>{const d=document.documentElement,s=k=>{try{return localStorage.getItem("merly:"+k)}catch{return null}};
const m=q=>matchMedia(q).matches;
d.dataset.theme=s("theme")||(m("(prefers-color-scheme: dark)")?"dark":"light");
const o=matchMedia("(min-height: 481px)"),a=()=>{d.dataset.motion=o.matches?s("motion")||(m("(prefers-reduced-motion: reduce)")?"off":"on"):"off"};a();o.addEventListener("change",a);
d.dataset.sons=s("sons")||"on";
for(const n of [...document.head.childNodes])if(n.nodeType===3)n.remove();
try{if(d.dataset.motion==="on"&&m("(min-width: 1025px) and (hover: hover) and (pointer: fine)")&&location.pathname==="/"&&(!location.hash||location.hash==="#haut")&&!sessionStorage.getItem("merly:vu"))d.dataset.charge="on"}catch{}})()`;
