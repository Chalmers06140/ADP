import {fields, formatNumber, transportModes, connectionModes, reportedModes} from './data.js';
import {api,getCase,esc,htmlLines,option,button,pill,title,throughput,gatewayLabel,copy,status,terminalCatalog,publicFormUrl,privateDashboardUrl} from './ui.js';
import {compareCases,medianThroughput,throughputClass,rankedPairs,mostDissimilar} from './similarity.js';
import {createMap} from './map.js';
import {bindDataControls,dataControls} from './admin-data.js';

const order=(rows,cases)=>[...rows].sort((a,b)=>cases.findIndex(c=>c.id===a.caseId)-cases.findIndex(c=>c.id===b.caseId));
const seaportLabel='Seaport(s) connected to the dry port';
const distanceLabel='Qualitative appreciation of distance';
const gatewayCell=row=>row.gateways.map(port=>port.name).join('\n');
const distanceCell=row=>row.gateways.map(port=>`${row.gateways.length>1?`${port.name} · `:''}${gatewayLabel(port)}`).join('\n');
const distanceClassCell=row=>row.distanceClass&&row.distanceClass!=='Unknown'?row.distanceClass:'Not reported';
const caseOptions=(selected,rows,cases)=>cases.map(c=>option(c.id,`${c.name}${rows.some(row=>row.caseId===c.id)?'':' · awaiting entry'}`,c.id===selected)).join('');
const matchRules=`<details class="coords"><summary>How pairs are ranked</summary><p>Each of three variables has equal weight: qualitative distance, annual TEU class and the group’s answer to “Is it a dry-port?”. The match rate is the share of comparable variables that agree. Pairs need at least two comparable variables to be ranked. If rates tie, the pair with more comparable variables appears first.</p><p>The annual TEU median uses all reported values in this dashboard. Values at or below it form one class and values above it form the other. The classes update when reported values change.</p></details>`;

function caseComparator(state,median) {
  const {submissions:rows,cases}=state;
  if (!getCase(state.a,cases)) state.a=rows[0]?.caseId||cases[0].id;
  if (!getCase(state.b,cases)) state.b=rows[1]?.caseId||cases.find(c=>c.id!==state.a)?.id;
  const a=rows.find(row=>row.caseId===state.a),b=rows.find(row=>row.caseId===state.b);
  const assessment=row=>`${row.assessment} · ${row.why}`;
  const specs=[[seaportLabel,gatewayCell],['Distance (km)',distanceCell],[distanceLabel,distanceClassCell],['Development direction',r=>r.direction],['Annual throughput',throughput],['Annual TEU class',r=>throughputClass(r.teu,median)],['Is it a dry-port?',assessment]];
  const rowsHtml=specs=>specs.map(([label,read])=>`<tr><th scope="row">${esc(label)}</th>${[a,b].map(row=>`<td>${row?htmlLines(read(row)):'<span class="muted">Awaiting entry</span>'}</td>`).join('')}</tr>`).join('');
  const headers=`<tr><th scope="col">Variable</th>${[state.a,state.b].map(id=>`<th scope="col"><button class="mini-action" data-map="${id}">${esc(getCase(id,cases).name)}</button></th>`).join('')}</tr>`;
  const match=a&&b&&a.caseId!==b.caseId?compareCases(a,b,median):null;
  return `<section class="panel inner">
    <div class="compare-controls"><label class="field">Case A<select id="first-case">${caseOptions(state.a,rows,cases)}</select></label><label class="field">Case B<select id="second-case">${caseOptions(state.b,rows,cases)}</select></label></div>
    ${match?.compared?`<p><strong>${match.same.length} of ${match.compared} comparable variables match.</strong> ${esc(match.same.join(' · '))}</p>`:''}
    <div class="table-wrap"><table class="data-table compare-grid"><thead>${headers}</thead><tbody>${rowsHtml(specs)}</tbody></table></div>${matchRules}
  </section>
  <section class="panel inner admin-intake"><div class="panel-heading"><h2>Reported advantages and disadvantages</h2><p>Read the groups’ qualitative observations alongside the connections and flows.</p></div>
    <div class="table-wrap"><table class="data-table compare-grid"><thead>${headers}</thead><tbody>${rowsHtml([['Advantages',r=>r.advantages],['Disadvantages',r=>r.disadvantages]])}</tbody></table></div>
  </section>`;
}

function pairExtremes(state,median) {
  const {cases,submissions}=state;
  const rows=order(submissions,cases);
  const ranked=rankedPairs(rows,median);
  const byId=new Map(cases.map(item=>[item.id,item]));
  const name=id=>byId.get(id).name;
  const best=ranked[0]?.score,worst=ranked.at(-1)?.score;
  const tied=ranked.length>0&&best===worst;
  function panel(label,pairs,detail) {
    return `<section class="panel inner">
      <div class="panel-heading"><h2>${label}</h2><p>${detail}</p></div>
      <ul class="atlas-list pair-list">${pairs.slice(0,5).map(pair=>`<li><button type="button" data-pair-left="${pair.left}" data-pair-right="${pair.right}"><span><strong>${esc(name(pair.left))} &amp; ${esc(name(pair.right))}</strong><small>${esc((label==='Most dissimilar'?pair.different:pair.same).join(' · ')||'No variables match')}</small></span>${pill(`${pair.same.length} of ${pair.compared} match`,'neutral')}</button></li>`).join('')}</ul>
      ${pairs.length>5?`<p class="compact-note">Showing 5 of ${pairs.length} tied pairs.</p>`:''}
    </section>`;
  }
  const extremes=ranked.length?`<div class="profile-layout">${panel(tied?'Comparable pairs':'Most similar',ranked.filter(pair=>pair.score===best),tied&&ranked.length>1?'These pairs have the same match rate.':'Open a pair to compare both cases.')}${tied?'':panel('Most dissimilar',ranked.filter(pair=>pair.score===worst).sort(mostDissimilar),'The fields shown under each pair are the ones that differ.')}</div>`:'<p class="notice">The ranking appears when two cases have at least two comparable variables.</p>';
  const columns=['Dry port',seaportLabel,'Distance (km)',distanceLabel,'Development direction','Annual throughput','Annual TEU class','Is it a dry-port?'];
  return extremes+`<section class="panel inner admin-intake">
    <div class="panel-heading"><h2>Case profiles</h2><p>${median===null?'A TEU split will appear once throughput is reported.':`Median annual throughput · ${formatNumber(median)} TEU`}</p></div>
    <div class="table-wrap"><table class="data-table profiles"><thead><tr>${columns.map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row"><button class="mini-action" data-map="${row.caseId}">${esc(name(row.caseId))}</button></th>${[gatewayCell(row),distanceCell(row),distanceClassCell(row),row.direction,throughput(row),throughputClass(row.teu,median),row.assessment].map(value=>`<td>${htmlLines(value)}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${columns.length}">Awaiting submissions</td></tr>`}</tbody></table></div>${matchRules}
  </section>`;
}

function comparator(root,state,openMap) {
  const median=medianThroughput(state.submissions);
  root.innerHTML=title('Connections & flows','Explore seaport connections, distance, and the scale of the seminar cases.',button(state.twoCases?'Ranked pairs':'Two-case comparison','id="compare-mode"'))+
    (state.twoCases?caseComparator(state,median):pairExtremes(state,median));
  root.onchange=e=>{
    const {id,value}=e.target;
    if (id==='first-case') state.a=value;
    else if (id==='second-case') state.b=value;
    else return;
    comparator(root,state,openMap);
    root.querySelector(`#${id}`)?.focus();
  };
  root.onclick=e=>{
    const action=e.target.closest('button');
    if (!action) return;
    if (action.dataset.map) {openMap(action.dataset.map);return;}
    if (action.dataset.pairLeft) {
      state.a=action.dataset.pairLeft;
      state.b=action.dataset.pairRight;
      state.twoCases=true;
    } else if (action.id==='compare-mode') state.twoCases=!state.twoCases;
    else return;
    comparator(root,state,openMap);
    root.querySelector('#compare-mode')?.focus();
  };
}
function themesView(root,state,highlight) {
  const {cases}=state;
  const rows=order(state.submissions,cases);
  const fieldsWithModes=[...fields,'Mode access'];
  const modeAccess=transportModes.map(theme=>({field:'Mode access',theme,caseIds:rows.filter(row=>reportedModes(row).includes(theme)).map(row=>row.caseId)}));
  const all=[...state.themes,...modeAccess];
  const matrixField=state.matrixField||(state.themes.some(t=>t.field==='Services')?'Services':'Mode access');
  const matrix=all.map((t,i)=>({...t,i})).filter(t=>matrixField==='All'||t.field===matrixField);
  const matrixLabel=matrixField==='All'?'Themes matrix':`${matrixField} matrix`;
  const open=state.themeDetail;
  const lookup=open?all[open.theme]:null;
  const contributors=lookup?rows.filter(row=>lookup.caseIds.includes(row.caseId)&&(!open.id||row.caseId===open.id)):[];
  const heading=title('Services, advantages & disadvantages','See what each dry port provides and what the groups say about the benefits and drawbacks.',pill(`${rows.length} of ${cases.length} submitted`));
  if (!rows.length) {
    root.onclick=null;
    root.onchange=null;
    root.innerHTML=heading+'<section class="panel empty">The matrix appears after the groups submit their cases.</section>';
    return;
  }
  const bars=(field,cls='')=>{
    const selected=all.map((item,i)=>({...item,i})).filter(item=>item.field===field).sort((a,b)=>b.caseIds.length-a.caseIds.length||a.theme.localeCompare(b.theme));
    return `<h3>${field}</h3><div class="bars">${selected.map(t=>{
      const n=rows.filter(row=>t.caseIds.includes(row.caseId)).length;
      return `<button class="bar ${cls}" data-theme="${t.i}" type="button"><span>${esc(t.theme)}</span><strong>${n}</strong><span class="track" aria-hidden="true"><i style="width:${100*n/Math.max(1,rows.length)}%"></i></span></button>`;
    }).join('')||'<span class="muted">No imported themes.</span>'}</div>`;
  };
  root.innerHTML=heading+`<div class="theme-layout"><section class="panel inner"><div class="panel-heading matrix-heading"><div><h2>${matrixLabel}</h2><p>${matrixField==='Mode access'?'Checkmarks show modes reported on at least one seaport connection.':'Open a column or checkmark to read the reported details.'}</p></div><label class="field">Matrix variable<select id="matrix-variable">${[...fieldsWithModes,'All'].map(field=>option(field,field==='All'?'All variables':field,matrixField===field)).join('')}</select></label></div>${matrix.length?`<div class="table-wrap"><table class="data-table matrix"><thead><tr><th scope="col">Terminal</th>${matrix.map(t=>`<th scope="col">${matrixField==='All'?`<small>${t.field}</small>`:''}<button class="mini-action" data-theme="${t.i}">${esc(t.theme)}</button></th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${esc(getCase(row.caseId,cases).name)}</th>${matrix.map(t=>`<td>${t.caseIds.includes(row.caseId)?`<button type="button" data-theme="${t.i}" data-id="${row.caseId}" aria-label="Read ${esc(t.theme)} for ${esc(getCase(row.caseId,cases).name)}">✓</button>`:'<span aria-label="Not reported">–</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="compact-note">✓ Reported · – Not reported</p>`:'<p class="empty">No themes have been added for this variable.</p>'}</section><section class="panel inner"><div class="panel-heading"><h2>Advantages and disadvantages</h2><p>Number of submitted cases that mention each theme.</p></div>${bars('Advantages')}${bars('Disadvantages','negative')}</section></div>`+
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
function renderAdmin(root,state,refresh,go) {
  const {cases}=state;
  const rows=order(state.submissions,cases);
  root.innerHTML=title('TA controls','Manage the seminar’s submissions and prepare the qualitative comparison.',pill(`${rows.length} of ${cases.length} submitted`))+
  `<div class="admin-layout"><section class="panel inner"><div class="panel-head"><h2>Import groupings</h2>${button('Copy qualitative responses','id="copy-responses"','small')}</div><label class="field">Paste the returned grouping table<textarea id="theme-import" placeholder='[{"field":"Services","theme":"Customs clearance","caseIds":["metroport"]}]'>${esc(state.importText??(state.themes.length?JSON.stringify(state.themes,null,2):''))}</textarea></label><p class="hint">Paste JSON or a tab-separated table with the columns Field, Theme and Case IDs.</p><div class="inline-actions">${button('Preview import','id="preview-import"','primary')}</div><p id="admin-status" class="status" role="status"></p><details class="coords" id="copy-details"><summary>View text for ChatGPT</summary><label class="field">Qualitative responses<textarea readonly id="qualitative-text">${esc(copyText(rows,cases))}</textarea></label></details></section><section class="panel inner"><h2>Grouping preview</h2><div id="admin-preview" class="admin-preview" aria-live="polite"></div>${button('Show on dashboard','id="publish-themes" disabled','primary')}</section></div>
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
        try {await copy(copyText(rows,cases));status(output,'The qualitative responses and grouping instructions are copied.');}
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
    if (view==='map') map=createMap(root,state,(a,b)=>{state.a=a;state.b=b;state.twoCases=true;go('compare');});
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
      const count=root.querySelector('.title-actions .pill');if (count) count.textContent=`${state.submissions.length} of ${state.cases.length} submitted`;
      const copyBox=root.querySelector('#qualitative-text');if (copyBox) copyBox.value=copyText(state.submissions,state.cases);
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
