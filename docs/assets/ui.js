import {cases, formatNumber} from './data.js';
export const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
export const htmlLines=value=>esc(value||'Not reported').replace(/\n/g,'<br>');
export const getCase=(id,catalog=cases)=>catalog.find(item=>item.id===id);
export const terminalCatalog=custom=>[...cases,...(custom||[])];
const backendOrigin='https://dry-port-atlas.captivatingaisle2.chatgpt.site';
const pagesRoot='https://chalmers06140.github.io/ADP/';
const onPages=typeof location!=='undefined' && location.origin===new URL(pagesRoot).origin;
export const publicFormUrl=pagesRoot;
export const publicDashboardUrl=new URL('dashboard/',pagesRoot).href;
export const privateDashboardUrl=new URL('/dashboard',backendOrigin).href;
export const assetURL=name=>new URL(name,import.meta.url).href;
export const option=(value,label=value,selected=false)=>`<option value="${esc(value)}"${selected?' selected':''}>${esc(label)}</option>`;
export const choices=(items,selected,placeholder)=>[placeholder?option('',placeholder,!selected):'',...items.map(value=>option(value,value,value===selected))].join('');
export const title=(heading,summary,actions='')=>`<div class="title-row"><div><h1>${esc(heading)}</h1><p>${esc(summary)}</p></div>${actions?`<div class="title-actions">${actions}</div>`:''}</div>`;
export const button=(label,attrs='',cls='')=>`<button type="button" class="btn ${cls}" ${attrs}>${esc(label)}</button>`;
export const pill=(label,cls='')=>`<span class="pill ${cls}">${esc(label)}</span>`;
export const gatewayLabel=port=>port.km===null?'Distance not reported':`${formatNumber(port.km)} km · ${port.basis==='Unknown'?'basis unknown':port.basis.toLowerCase()}`;
export const throughput=item=>item.teu===null?'Not reported':`${formatNumber(item.teu)} TEU · ${item.year}`;
export async function api(path,body,method=body===undefined?'GET':'POST') {
  const response=await fetch(onPages ? new URL(path,backendOrigin) : path,{method,headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
  if (!response.ok) {
    let message='';
    try {message=(await response.json()).error;} catch {}
    throw new Error(message||'The atlas is temporarily unavailable. Please try again.');
  }
  return response.json();
}
export function status(element,message,error=false) {
  if (!element) return;
  element.textContent=message;
  element.dataset.error=String(error);
}
export async function copy(value) {
  if (navigator.clipboard) await navigator.clipboard.writeText(value);
  else throw new Error('Clipboard access is unavailable in this browser.');
}
