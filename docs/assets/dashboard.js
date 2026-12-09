import {fields, formatNumber, transportModes, connectionModes, reportedModes} from './data.js';
import {api,getCase,esc,htmlLines,option,button,pill,title,throughput,copy,status,terminalCatalog,publicFormUrl,privateDashboardUrl} from './ui.js';
import {medianThroughput,throughputClass,rankedPairs,mostDissimilar} from './similarity.js';
import {createMap} from './map.js';
import {bindDataControls,dataControls} from './admin-data.js';

const order=(rows,cases)=>[...rows].sort((a,b)=>cases.findIndex(c=>c.id===a.caseId)-cases.findIndex(c=>c.id===b.caseId));
const seaportLabel='Seaport(s) connected to the dry port';
const distanceLabel='Qualitative appreciation of distance';
const assessmentAnswers={Yes:'Dry port',No:'Not a dry port',Borderline:'Borderline dry port'};
function pairAnswer(label,value,median) {
  if (label==='Is it a dry-port?') return assessmentAnswers[value];
  if (label!=='Annual TEU class') return value;
  const rounded=Math.ceil(median/1000)*1000;
  const cutoff=`${rounded===median?'':'about '}${formatNumber(rounded)} TEU/year`;
  return value==='Above median'?`Above ${cutoff}`:`At or below ${cutoff}`;
}
const gatewayCell=row=>row.gateways.map(port=>port.name).join('\n');
const distanceCell=row=>row.gateways.map(port=>`${row.gateways.length>1?`${port.name} · `:''}${port.km==null?'Not reported':`${formatNumber(port.km)} km`}`).join('\n');
const distanceClassCell=row=>row.distanceClass&&row.distanceClass!=='Unknown'?row.distanceClass:'Not reported';
const matchRules=`<details class="coords"><summary>How pairs are ranked</summary><p>The four variables are annual TEU class, qualitative distance, development direction and the dry-port classification. Most in common ranks pairs by the number of matches out of four. Most different ranks pairs by the number of reported differences. Pairs need at least two comparable variables to be ranked. When counts tie, the pair with more comparable variables appears first.</p><p>The annual TEU median uses all reported values in this dashboard. Values at or below it form one class and values above it form the other. Pair labels show the threshold rounded up to the nearest 1,000 TEU. The ranking uses the exact median.</p></details>`;

function pairExtremes(state,median) {
  const {cases,submissions}=state;
  const rows=order(submissions,cases);
  const ranked=rankedPairs(rows,median);
  const byId=new Map(cases.map(item=>[item.id,item]));
  const name=id=>byId.get(id).name;
  const best=ranked.filter(pair=>pair.score===ranked[0]?.score);
  const mostDifferent=[...ranked].sort(mostDissimilar);
  const worst=mostDifferent.filter(pair=>pair.different.length===mostDifferent[0]?.different.length);
  const tied=ranked.length>0&&best.length===ranked.length&&worst.length===ranked.length;
  function panel(label,pairs,detail,showDifferences=false) {
    const list=items=>`<ul class="atlas-list pair-list">${items.map(pair=>{
      const answers=showDifferences?pair.different.map(({label,left,right})=>`${pairAnswer(label,left,median)} vs ${pairAnswer(label,right,median)}`)
        :pair.same.map(({label,left})=>pairAnswer(label,left,median));
      const missing=pair.unavailable.length?`<small>Unavailable for comparison: ${esc(pair.unavailable.join(', '))}</small>`:'';
      return `<li><span><strong>${esc(name(pair.left))} &amp; ${esc(name(pair.right))}</strong><small>${esc(answers.join(' · ')||(showDifferences?'No reported differences':'No shared answers'))}</small>${missing}</span>${pill(`${pair.same.length} of ${pair.total} match`,'neutral')}</li>`;
    }).join('')}</ul>`;
    return `<section class="panel inner">
      <div class="panel-heading"><h2>${label}</h2><p>${detail}</p></div>
      ${list(pairs.slice(0,5))}
      ${pairs.length>5?`<details class="coords"><summary>Show ${pairs.length-5} more tied pairs</summary>${list(pairs.slice(5))}</details>`:''}
    </section>`;
  }
  const extremes=ranked.length?`<div class="profile-layout">${panel(tied?'Comparable pairs':'Most in common',best,tied?'These pairs have the same number of matches and differences.':'The answers shown are shared by both cases.')}${tied?'':panel('Most different',worst,'Each difference follows the order of the case names.',true)}</div>`:'<p class="notice">The ranking appears when two cases have at least two comparable variables.</p>';
  const teuClassLabel=median===null?'Annual TEU class':`Annual TEU class (Median = ${formatNumber(median)})`;
  const columns=['Dry port',seaportLabel,'Distance (km)',distanceLabel,'Development direction','Annual throughput',teuClassLabel,'Is it a dry-port?'];
  return `<section class="panel inner">
    <div class="panel-heading"><h2>Case profiles</h2>${median===null?'<p>A TEU split will appear once throughput is reported.</p>':''}</div>
    <div class="table-wrap"><table class="data-table profiles"><thead><tr>${columns.map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row"><button class="mini-action" data-map="${row.caseId}">${esc(name(row.caseId))}</button></th>${[gatewayCell(row),distanceCell(row),distanceClassCell(row),row.direction,throughput(row),throughputClass(row.teu,median),row.assessment].map(value=>`<td>${htmlLines(value)}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${columns.length}">Awaiting submissions</td></tr>`}</tbody></table></div>
  </section><div class="stack admin-intake">${extremes}${matchRules}</div>`;
}

function comparator(root,state,openMap) {
  root.innerHTML=title('Connections & flows')+
    pairExtremes(state,medianThroughput(state.submissions));
  root.onclick=e=>{
    const id=e.target.closest('button')?.dataset.map;
    if (id) openMap(id);
  };
}
function themesView(root,state,highlight) {
  const {cases}=state;
  const rows=order(state.submissions,cases);
  const modeAccess=transportModes.map(theme=>({field:'Mode access',theme,caseIds:rows.filter(row=>reportedModes(row).includes(theme)).map(row=>row.caseId)}));
  const all=[...state.themes,...modeAccess];
  const matrixField=state.matrixField||'Services';
  const matrix=all.map((t,i)=>({...t,i})).filter(t=>t.field===matrixField||(matrixField==='Services'&&t.field==='Mode access'));
  const matrixLabel=matrixField==='Services'?'Services and mode access':`Reported ${matrixField.toLowerCase()}`;
  const open=state.themeDetail;
  const lookup=open?all[open.theme]:null;
  const contributors=lookup?rows.filter(row=>lookup.caseIds.includes(row.caseId)&&(!open.id||row.caseId===open.id)):[];
  const heading=title('Services, advantages & disadvantages','See what each dry port provides and what the groups say about the benefits and drawbacks.');
  if (!rows.length) {
    root.onclick=null;
    root.onchange=null;
    root.innerHTML=heading+'<section class="panel empty">The matrix appears after the groups submit their cases.</section>';
    return;
  }
  root.innerHTML=heading+`<section class="panel inner"><div class="panel-heading matrix-heading"><h2>${matrixLabel}</h2><label class="field">Show<select id="matrix-variable">${fields.map(field=>option(field,field,matrixField===field)).join('')}</select></label></div>${matrix.length?`<div class="table-wrap"><table class="data-table matrix"><thead><tr><th scope="col">Terminal</th>${matrix.map(t=>`<th scope="col">${t.field==='Mode access'?`<small>${t.field}</small>`:''}<button class="mini-action" data-theme="${t.i}">${esc(t.theme)}</button></th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${esc(getCase(row.caseId,cases).name)}</th>${matrix.map(t=>`<td>${t.caseIds.includes(row.caseId)?`<button type="button" data-theme="${t.i}" data-id="${row.caseId}" aria-label="Read ${esc(t.theme)} for ${esc(getCase(row.caseId,cases).name)}">✓</button>`:'<span aria-label="Not reported">–</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="compact-note">✓ Reported · – Not reported</p>`:'<p class="empty">No themes have been added for this variable.</p>'}</section>`+
    (lookup?`<section class="panel inner detail-drawer" id="theme-detail" tabindex="-1"><div class="panel-head"><h2>${esc(lookup.theme)}</h2>${contributors.length?button('Highlight cases on map','id="theme-map"'):''}</div><dl>${contributors.map(row=>`<dt>${esc(getCase(row.caseId,cases).name)}</dt><dd>${esc(lookup.field==='Mode access'?row.gateways.filter(port=>connectionModes(port.mode).includes(lookup.theme)).map(port=>`${port.name} · ${port.mode}`).join('\n'):row[lookup.field.toLowerCase()]||'No wording reported')}</dd>`).join('')}</dl></section>`:'');
  root.onchange=e=>{
    if (e.target.id!=='matrix-variable') return;
    state.matrixField=e.target.value;
    state.themeDetail=null;
    themesView(root,state,highlight);
    root.querySelector('#matrix-variable')?.focus();
  };
  root.onclick=e=>{
    const action=e.target.closest('button');if (!action) return;
    if (action.dataset.theme!==undefined) {
      state.themeDetail={theme:Number(action.dataset.theme),id:action.dataset.id||''};
      themesView(root,state,highlight); const item=root.querySelector('#theme-detail');item?.focus({preventScroll:true});item?.scrollIntoView({block:'nearest'});
    }
    if (action.id==='theme-map'&&lookup) highlight(lookup);
  };
}
function normalizeFields(value) {return {service:'Services',services:'Services',advantage:'Advantages',advantages:'Advantages',disadvantage:'Disadvantages',disadvantages:'Disadvantages'}[String(value).trim().toLowerCase()];}
export function parseThemes(content,rows) {
  const text=content.trim().replace(/^```(?:json|tsv|text)?\s*/i,'').replace(/\s*```$/,'');
  if (!text) throw new Error('Paste a JSON array or a tab-separated table first.');
  const items=text.startsWith('[')?JSON.parse(text):text.split(/\r?\n/).map(line=>line.split('\t')).filter(row=>row[0].toLowerCase()!=='field').map(([field,theme,ids])=>({field,theme,caseIds:ids?.split(',')}));
  if (!Array.isArray(items) || !items.length || items.length>100) throw new Error('Paste between one and 100 themes.');
  const seen=new Set(), allowed=new Set(rows.map(r=>r.caseId));
  return items.map(({field,theme,caseIds},i)=>{
    field=normalizeFields(field);
    theme=typeof theme==='string'?theme.trim():'';
    if (!fields.includes(field)||!theme||theme.length>90||!Array.isArray(caseIds)) throw new Error(`Check the field, theme label and case IDs on row ${i+1}.`);
    const key=`${field}:${theme.toLowerCase()}`;
    if(seen.has(key))throw new Error(`Merge the duplicate theme “${theme}”.`);
    seen.add(key);
    caseIds=[...new Set(caseIds.map(id=>String(id).trim()).filter(Boolean))];
    if(!caseIds.length||caseIds.some(id=>!allowed.has(id)))throw new Error(`“${theme}” needs valid submitted case IDs.`);
    return {field,theme,caseIds};
  });
}
function copyText(rows,cases) {
  const inputs=order(rows,cases).map(row=>({id:row.caseId,terminal:getCase(row.caseId,cases).name,services:row.services,advantages:row.advantages,disadvantages:row.disadvantages}));
  return 'Group these dry-port seminar responses by similar meaning, separately for Services, Advantages and Disadvantages. Use only reported responses. Distinguish functions with materially different meanings. Return only a JSON array of {"field":"Services|Advantages|Disadvantages","theme":"Short label","caseIds":["id"]}. Keep case IDs exactly as supplied. A case may appear in multiple themes.\n\n'+JSON.stringify(inputs,null,2);
}
function qualitativeTable(rows,cases) {
  if (!rows.length) return '<p class="muted">No submissions yet.</p>';
  const columns=fields.map(field=>`<th scope="col">${esc(field)}</th>`).join('');
  const entries=order(rows,cases).map(row=>{
    const values=fields.map(field=>`<td>${htmlLines(row[field.toLowerCase()])}</td>`).join('');
    return `<tr><th scope="row">${esc(getCase(row.caseId,cases).name)}</th>${values}</tr>`;
  }).join('');
  return `<div class="table-wrap" role="region" aria-label="Qualitative responses by terminal" tabindex="0">
    <table class="data-table qualitative-table"><thead><tr><th scope="col">Terminal</th>${columns}</tr></thead><tbody>${entries}</tbody></table>
  </div>`;
}
function renderAdmin(root,state,refresh,go) {
  const {cases}=state;
  const rows=order(state.submissions,cases);
  root.innerHTML=title('TA controls','Manage the seminar’s submissions and prepare the qualitative comparison.')+
  `<div class="admin-layout"><section class="panel inner"><div class="panel-head"><h2>Import groupings</h2>${button('Copy qualitative responses','id="copy-responses"','small')}</div><label class="field">Paste the returned grouping table<textarea id="theme-import" placeholder='[{"field":"Services","theme":"Customs clearance","caseIds":["metroport"]}]'>${esc(state.importText??(state.themes.length?JSON.stringify(state.themes,null,2):''))}</textarea></label><p class="hint">Paste JSON or a tab-separated table with the columns Field, Theme and Case IDs.</p><div class="inline-actions">${button('Preview import','id="preview-import"','primary')}</div><p id="admin-status" class="status" role="status"></p><details class="coords" id="copy-details"><summary>View text for ChatGPT</summary><label class="field">Qualitative responses<textarea readonly id="qualitative-text">${esc(copyText(rows,cases))}</textarea></label></details></section><section class="panel inner"><h2>Grouping preview</h2><div id="admin-preview" class="admin-preview" aria-live="polite"></div>${button('Show on dashboard','id="publish-themes" disabled','primary')}</section></div>
  <details class="panel inner admin-intake qualitative-responses"><summary>View qualitative responses</summary><div id="qualitative-preview">${qualitativeTable(state.submissions,cases)}</div></details>
  <section class="panel inner admin-intake"><div class="panel-head"><h2>Class submissions</h2>${pill(state.accepting?'Open':'Closed',state.accepting?'':'warn')}</div><div class="inline-actions">${button(state.accepting?'Close submissions':'Open submissions','id="toggle-intake"')}${button('Copy student link','id="copy-link"')}${button('Download responses','id="download"','small')}</div><p class="status" id="intake-status" role="status"></p><details class="coords"><summary>Manage individual cases</summary><ul class="atlas-list">${rows.map(row=>`<li><div class="panel-head"><span>${esc(getCase(row.caseId,cases).name)}${row.public?'':' · TA only'}</span>${button('Reopen',`data-reopen="${row.caseId}"`,'danger small')}</div></li>`).join('')||'<li>No submissions yet.</li>'}</ul></details></section>`+dataControls;
  bindDataControls(root,state,refresh,go);
  const output=root.querySelector('#admin-status');
  let preview=null;
  root.oninput=e=>{if(e.target.id==='theme-import'){state.importText=e.target.value;preview=null;root.querySelector('#publish-themes').disabled=true;root.querySelector('#admin-preview').textContent='Preview the updated grouping before publishing.';}};
  root.onclick=async e=>{
    const action=e.target.closest('button'); if (!action) return;
    const intake=root.querySelector('#intake-status');
    try {
      if (action.id==='copy-responses') {
        try {await copy(copyText(state.submissions,state.cases));status(output,'The qualitative responses and grouping instructions are copied.');}
        catch {root.querySelector('#copy-details').open=true;root.querySelector('#qualitative-text').select();status(output,'Copy the selected text.');}
      }
      if (action.id==='preview-import') {
        preview=parseThemes(root.querySelector('#theme-import').value,rows);
        root.querySelector('#admin-preview').innerHTML=preview.map(t=>`<article><p class="muted">${esc(t.field)}</p><h3>${esc(t.theme)}</h3><p>${esc(t.caseIds.map(id=>getCase(id,cases).name).join(', '))}</p></article>`).join('');
        root.querySelector('#publish-themes').disabled=false;status(output,`${preview.length} themes ready to review.`);
      }
      if (action.id==='publish-themes'&&preview) {
        action.disabled=true;
        await api('/api/ta/themes',{themes:preview});
        state.importText=undefined;await refresh(false);go('themes');
      }
      if (action.id==='toggle-intake') {
        action.disabled=true;await api('/api/ta/settings',{accepting:!state.accepting});await refresh(false);go('admin');
      }
      if (action.id==='copy-link') {await copy(publicFormUrl);status(intake,'Student link copied.');}
      if (action.id==='download') {
        const url=URL.createObjectURL(new Blob([JSON.stringify({submissions:rows,themes:state.themes},null,2)],{type:'application/json'}));
        Object.assign(document.createElement('a'),{href:url,download:'dry-port-atlas-responses.json'}).click();setTimeout(()=>URL.revokeObjectURL(url),2000);
      }
      if (action.dataset.reopen&&confirm(`Remove the current submission for ${getCase(action.dataset.reopen,cases).name} so the group can submit again?`)) {
        await api(`/api/ta/case?id=${action.dataset.reopen}&epoch=${encodeURIComponent(state.epoch)}`,undefined,'DELETE');await refresh(false);go('admin');
      }
    } catch (error) {
      action.disabled=false;status(['copy-link','toggle-intake','download'].includes(action.id)||action.dataset.reopen?intake:output,error.message,true);
    }
  };
}
export async function showDashboard(root,{admin=false}={}) {
  const nav=document.querySelector('#navigation');
  const foot=document.querySelector('#footer-link');
  if (!admin) {foot.href=privateDashboardUrl;foot.textContent='TA sign-in';}
  const state={submissions:[],themes:[],accepting:true,cases:terminalCatalog()};
  let current='map',map,signature='';
  const labels=[['map','Map'],['compare','Connections & flows'],['themes','Services, advantages & disadvantages'],...(admin?[['admin','TA controls']]:[])];
  const linkMap=id=>{state.mapSelected=id;go('map');};
  const highlight=theme=>{state.highlightTheme=theme;state.mapColor='theme';state.mapSelected='';go('map');};
  function go(view) {
    current=view;
    map?.destroy();map=null;
    root.onclick=null;root.onchange=null;root.oninput=null;
    nav.innerHTML=labels.map(([id,label])=>`<button type="button" data-view="${id}" ${view===id?'aria-current="page"':''}>${label}</button>`).join('');
    if (view==='map') map=createMap(root,state);
    if (view==='compare') comparator(root,state,linkMap);
    if (view==='themes') themesView(root,state,highlight);
    if (view==='admin') renderAdmin(root,state,refresh,go);
  }
  async function refresh(paint=true) {
    const latest=await api(admin?'/api/ta/data':'/api/public-dashboard');
    const actual=JSON.stringify(latest);
    if (actual===signature) return;
    signature=actual;Object.assign(state,latest,{cases:terminalCatalog(latest.terminals)});
    if (paint && current==='map') map?.update();
    if (paint && (current==='compare'||current==='themes')) go(current);
    if (paint && current==='admin') {
      const copyBox=root.querySelector('#qualitative-text');if (copyBox) copyBox.value=copyText(state.submissions,state.cases);
      const table=root.querySelector('#qualitative-preview');if (table) table.innerHTML=qualitativeTable(state.submissions,state.cases);
    }
  }
  await refresh(false);go('map');
  nav.onclick=e=>{const action=e.target.closest('[data-view]');if (action) go(action.dataset.view);};
  const poll=setInterval(()=>{
    if (document.hidden) return;
    refresh().catch(error=>{
      if (admin&&error.status===401) {clearInterval(poll);location.reload();}
    });
  },4500);
}
