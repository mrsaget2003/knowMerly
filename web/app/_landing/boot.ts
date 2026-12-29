/** Lancé avant l'affichage, pour éviter un changement visible de thème ou de mouvement. */
export const bootScript = `(()=>{const d=document.documentElement,s=k=>{try{return localStorage.getItem("merly:"+k)}catch{return null}};
const m=q=>matchMedia(q).matches;
d.dataset.theme=s("theme")||(m("(prefers-color-scheme: dark)")?"dark":"light");
d.dataset.motion=s("motion")||(m("(prefers-reduced-motion: reduce)")?"off":"on");
d.dataset.sons=s("sons")||"on";
try{if(d.dataset.motion==="on"&&location.pathname==="/"&&(!location.hash||location.hash==="#haut")&&!sessionStorage.getItem("merly:vu"))d.dataset.charge="on"}catch{}})()`;
