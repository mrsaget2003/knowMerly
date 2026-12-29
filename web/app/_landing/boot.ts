/** Lancé avant l'affichage, pour éviter un changement visible de thème ou d'intro. */
export const bootScript = `(()=>{const d=document.documentElement,s=(k,b)=>{try{return b.getItem("merly:"+k)}catch{return null}};
const m=q=>matchMedia(q).matches;
d.dataset.theme=s("theme",localStorage)||(m("(prefers-color-scheme: dark)")?"dark":"light");
d.dataset.motion=s("motion",localStorage)||(m("(prefers-reduced-motion: reduce)")?"off":"on");
d.dataset.intro=d.dataset.motion==="off"||location.hash||s("intro",sessionStorage)?"off":"on"})()`;
