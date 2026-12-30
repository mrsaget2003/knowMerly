/** Lancé avant l'affichage, pour éviter un changement visible de thème ou de mouvement. Pas d'animation sur téléphone ni tablette. */
export const bootScript = `(()=>{const d=document.documentElement,s=k=>{try{return localStorage.getItem("merly:"+k)}catch{return null}};
const m=q=>matchMedia(q).matches;
d.dataset.theme=s("theme")||(m("(prefers-color-scheme: dark)")?"dark":"light");
const o=matchMedia("(min-width: 1025px) and (hover: hover) and (pointer: fine)"),a=()=>{d.dataset.motion=o.matches?s("motion")||(m("(prefers-reduced-motion: reduce)")?"off":"on"):"off"};a();o.addEventListener("change",a);
d.dataset.sons=s("sons")||"on";
try{if(d.dataset.motion==="on"&&location.pathname==="/"&&(!location.hash||location.hash==="#haut")&&!sessionStorage.getItem("merly:vu"))d.dataset.charge="on"}catch{}})()`;
