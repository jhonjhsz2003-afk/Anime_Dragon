const validColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const validAsset=value=>typeof value==='string'&&(/^[a-f0-9-]{36}$/i.test(value)||(/^\/assets\/(?!profile-media\/)[a-z0-9_./-]+\.(?:png|jpe?g|webp|gif)$/i.test(value)&&!value.split('/').some(part=>part==='.'||part==='..')));
export const siteAssetUrl=asset=>/^[a-f0-9-]{36}$/i.test(String(asset||''))?`/api/site/assets/${asset}`:validAsset(asset)?asset:'';
let current=null;
function apply(config={}){
 const root=document.documentElement,body=document.body,bg=validColor(config.backgroundColor)?config.backgroundColor:'#080808',panel=validColor(config.panelColor)?config.panelColor:'#131313',accent=validColor(config.accentColor)?config.accentColor:'#67c8ff',text=validColor(config.textColor)?config.textColor:'#fafafa',overlay=Math.max(0,Math.min(85,Number(config.overlay)||0));
 root.style.setProperty('--bg',bg);root.style.setProperty('--panel',panel);root.style.setProperty('--panel2',panel);root.style.setProperty('--cyan',accent);root.style.setProperty('--cyan2',accent);root.style.setProperty('--blue',accent);root.style.setProperty('--text',text);
 let theme=document.getElementById('site-theme-runtime');if(!theme){theme=document.createElement('style');theme.id='site-theme-runtime';document.head.append(theme)}theme.textContent=`:root{--bg:${bg};--panel:${panel};--panel2:${panel};--cyan:${accent};--cyan2:${accent};--blue:${accent};--text:${text}}body{color:${text}}.rail-card,.continue-card,.schedule-card,.genre,.empty,.card .poster-wrap,.profile-cover{background-color:${panel}}.section-link,.top-nav a.active,.profile-tabs button.active{color:${accent}}`;
 const url=siteAssetUrl(config.backgroundAsset);root.style.backgroundColor=bg;root.style.backgroundImage=url?`url("${url}")`:'none';root.style.backgroundSize='cover';root.style.backgroundPosition='center top';root.style.backgroundAttachment='fixed';
 body.style.backgroundColor=bg;body.style.backgroundImage=url?`linear-gradient(180deg,rgba(4,8,16,${overlay/100}),rgba(4,8,16,${Math.min(.92,overlay/100+.08)}) 58%,rgba(4,8,16,${Math.min(.96,overlay/100+.2)})),url("${url}")`:'none';body.style.backgroundAttachment='fixed';body.style.backgroundSize='cover';body.style.backgroundPosition='center top';
 current=config;drawStickers(config.stickers||[]);
}
function drawStickers(items){
 let layer=document.getElementById('site-decoration-layer');if(!layer){layer=document.createElement('div');layer.id='site-decoration-layer';layer.setAttribute('aria-hidden','true');document.body.append(layer)}
 layer.replaceChildren();for(const item of Array.isArray(items)?items.slice(0,12):[]){const src=siteAssetUrl(item?.asset);if(!src)continue;const image=document.createElement('img');image.src=src;image.alt='';image.draggable=false;image.style.left=`${Math.max(0,Math.min(100,Number(item.x)||0))}%`;image.style.top=`${Math.max(0,Math.min(100,Number(item.y)||0))}%`;image.style.width=`${Math.max(32,Math.min(220,Number(item.size)||72))}px`;image.style.transform=`translate(-50%,-50%) rotate(${Math.max(-45,Math.min(45,Number(item.rotation)||0))}deg)`;layer.append(image)}
}
export async function loadSiteAppearance(){try{const response=await fetch('/api/site/config',{credentials:'same-origin',cache:'no-store'});const data=await response.json();if(response.ok&&data?.ok&&data.config)apply(data.config)}catch{} }
export function setSiteAppearance(config){apply(config)}
window.addEventListener('site-config-updated',event=>{if(event.detail)apply(event.detail)});
