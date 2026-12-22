"use client";
import {useSyncExternalStore} from "react";

const getTheme=()=>document.documentElement.dataset.theme==="dark";
const getServerTheme=()=>false;
function subscribeTheme(change:()=>void){
 const observer=new MutationObserver(change);
 observer.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
 return ()=>observer.disconnect();
}
export function ThemeToggle(){
 const dark=useSyncExternalStore(subscribeTheme,getTheme,getServerTheme);
 function toggle(){const value=document.documentElement.dataset.theme!=="dark";document.documentElement.dataset.theme=value?"dark":"light";try{localStorage.setItem("matchanaliz-dark",String(value));}catch{}}
 return <button className="theme-toggle" type="button" role="switch" aria-checked={dark} aria-label="Koyu mod" title={dark?"Açık moda geç":"Koyu moda geç"} onClick={toggle}><span aria-hidden="true">{dark?"☀":"☾"}</span></button>;
}
