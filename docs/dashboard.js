import {fields} from './data.js';
import {api,getCase,esc,htmlLines,option,button,pill,title,throughput,gatewayLabel,copy,status,terminalCatalog,publicFormUrl,privateDashboardUrl} from './ui.js';
import {mainPort,countMatches,comparisonVariables} from './similarity.js';
import {createMap} from './map.js';
import {bindDataControls,dataControls} from './admin-data.js';

const order=(rows,cases)=>[...rows].sort((a,b)=>cases.findIndex(c=>c.id===a.caseId)-cases.findIndex(c=>c.id===b.caseId));
const gatewayCell=row=>row.gateways.map((p,i)=>`${p.name}${i===row.mainGateway&&row.gateways.length>1?' (main)':''}`).join('\n');
const distanceCell=row=>row.gateways.map(p=>`${row.gateways.length>1?`${p.name}: `:''}${gatewayLabel(p)} · ${p.mode}`).join('\n');
const caseOptions=(selected,rows,cases)=>cases.map(c=>option(c.id,`${c.name}${rows.some(row=>row.caseId===c.id)?'':' · awaiting entry'}`,c.id===selected)).join('');
function comparator(root,state,openMap) {
  const {submissions:rows,cases}=state;
  if (!getCase(state.a,cases)) state.a=rows[0]?.caseId||cases[0].id;
  if (!getCase(state.b,cases)) state.b=rows[1]?.caseId||cases[1].id;
  const a=rows.find(r=>r.caseId===state.a),b=rows.find(r=>r.caseId===state.b);
  const specs=[['Seaports',gatewayCell],['Distance and mode',distanceCell],['Development direction',r=>r.direction],['Annual throughput',throughput],['Services',r=>r.services],['Advantages',r=>r.advantages],['Disadvantages',r=>r.disadvantages],['Dry-port assessment',r=>`${r.assessment} · ${r.why}`]];
  let body;
  if (state.allCases) {
    body=allCasesTable(state);
  } else {
    const match=a&&b&&a.caseId!==b.caseId?countMatches(a,b,state.themes):null;
    const matchSummary=match?`<section class="panel inner admin-intake"><h2>${match.same.length} of ${match.compared} comparable variables match</h2><p class="hint">${match.same.length?esc(match.same.join(' · ')):'These cases have no matching variables in the reported fields.'}</p><details class="coords"><summary>How matches are counted</summary><p>Gateway distance and TEU count as matches when the smaller value is at least 90% of the larger one. Distance must share a measurement basis and throughput must share a reporting year. Services match when the reported categories or entries are the same. Missing information is skipped.</p></details></section>`:'';
    body=`<section class="panel inner"><div class="compare-controls"><label class="field">Case A<select id="first-case">${caseOptions(state.a,rows,cases)}</select></label><label class="field">Case B<select id="second-case">${caseOptions(state.b,rows,cases)}</select></label></div><div class="table-wrap"><table class="data-table compare-grid"><thead><tr><th scope="col">Criterion</th><th scope="col"><button class="mini-action" data-map="${state.a}">${esc(getCase(state.a,cases).name)}</button></th><th scope="col"><button class="mini-action" data-map="${state.b}">${esc(getCase(state.b,cases).name)}</button></th></tr></thead><tbody>${specs.map(([label,read])=>`<tr><th scope="row">${esc(label)}</th>${[a,b].map(row=>`<td>${row?htmlLines(read(row)):'<span class="muted">Awaiting entry</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`+matchSummary;
  }
  root.innerHTML=title('Compare cases','Compare gateway connections, terminal services and the groups’ dry-port assessments.',button(state.allCases?'Two-case comparison':'Multiple-case comparison','id="compare-mode"'))+body;
  root.onchange=e=>{
    const {id,value}=e.target;
    if (id==='first-case') state.a=value;
    else if (id==='second-case') state.b=value;
    else if (id==='case-sort') state.sort=value;
    else if (id==='distance-basis') state.basis=value;
    else if (id==='reference-case') state.reference=value;
    else if (e.target.name==='comparison-variable') {
      state.selectedVariables=e.target.checked?[...state.selectedVariables,value]:state.selectedVariables.filter(key=>key!==value);
    } else return;
    comparator(root,state,openMap);root.querySelector(`#${id}`)?.focus();
  };
  root.onclick=e=>{
    const action=e.target.closest('button');if (!action) return;
    if (action.id==='compare-mode') {state.allCases=!state.allCases;comparator(root,state,openMap);}
    if (['all-variables','no-variables'].includes(action.id)) {
      state.selectedVariables=action.id==='all-variables'?comparisonVariables.map(([key])=>key):[];
      comparator(root,state,openMap);
      root.querySelector(`#${action.id}`)?.focus();
    }
    if (action.dataset.map) openMap(action.dataset.map);
  };
}
function allCasesTable(state) {
  const {cases,submissions:rows,themes}=state;
  const submissions=new Map(rows.map(row=>[row.caseId,row]));
  if (!submissions.has(state.reference)) state.reference=cases.find(c=>submissions.has(c.id))?.id;
  const reference=submissions.get(state.reference);
  const selected=state.selectedVariables??=comparisonVariables.map(([key])=>key);
  const sort=state.sort||'matches';
  const entries=cases.map(c=>{
    const row=submissions.get(c.id);
    const match=reference&&row&&c.id!==state.reference?countMatches(reference,row,themes,selected):null;
    return {c,row,port:mainPort(row),match};
  });
  const comparableDistance=port=>port?.km!=null&&port.basis===state.basis?port.km:Infinity;
  if (sort==='distance') entries.sort((a,b)=>comparableDistance(a.port)-comparableDistance(b.port)||a.c.name.localeCompare(b.c.name));
  if (sort==='matches') entries.sort((a,b)=>
    Number(b.c.id===state.reference)-Number(a.c.id===state.reference)
      || (b.match?.same.length??-1)-(a.match?.same.length??-1)
      || (b.match?.compared??-1)-(a.match?.compared??-1));
  const bases=['Rail route','Road route','Water route','Combined route','Straight line'];
  return `<section class="panel inner">
    <div class="toolbar comparison-toolbar">
      <label class="field">Reference terminal<select id="reference-case" ${reference?'':'disabled'}>${reference?cases.filter(c=>submissions.has(c.id)).map(c=>option(c.id,c.name,c.id===state.reference)).join(''):option('','Awaiting submissions')}</select></label>
      <label class="field">Sort cases<select id="case-sort">${[['matches','Most matches'],['assigned','Assigned order'],['distance','Main gateway distance']].map(([key,label])=>option(key,label,sort===key)).join('')}</select></label>
      ${sort==='distance'?`<label class="field">Measurement basis<select id="distance-basis">${bases.map(basis=>option(basis,basis,state.basis===basis)).join('')}</select></label>`:''}
    </div>
    <fieldset class="match-criteria"><legend>Variables to match</legend><div class="criteria-options">${comparisonVariables.map(([key,label])=>`<label><input id="criterion-${key}" name="comparison-variable" type="checkbox" value="${key}" ${selected.includes(key)?'checked':''}> ${label}</label>`).join('')}</div>
    <div class="inline-actions">${button('Select all','id="all-variables"','small')}${button('Clear','id="no-variables"','small')}<span class="compact-note" aria-live="polite">${selected.length} of ${comparisonVariables.length} selected</span></div></fieldset>
    <details class="coords"><summary>How matches are counted</summary><p>Distance and annual TEU match when the smaller value is at least 90% of the larger one. Distances must use the same basis and TEU must come from the same reporting year. Seaports match when the lists contain the same ports. Services, advantages and disadvantages match when both cases have the same set of TA themes, or the same reported entries if either case has no theme assignments for that field. Missing or incomparable values are skipped.</p></details>
    <div class="table-wrap match-table"><table class="data-table"><thead><tr>${['Terminal','Matches','Main gateway','Mode','Distance','Development','Annual throughput','Assessment'].map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${entries.map(({c,row,port,match})=>{
      const isReference=c.id===state.reference;
      const summary=isReference?'Reference case':!row?'Awaiting entry':!selected.length?'Select variables':!match?.compared?'No comparable values':`${match.same.length} of ${match.compared}`;
      const matching=match?.same.length?`<small>${esc(match.same.join(' · '))}</small>`:'';
      const facts=row?[port.name,port.mode,gatewayLabel(port),row.direction,throughput(row),row.assessment]:['','','','','',''];
      return `<tr ${isReference?'class="is-current"':''}><th scope="row"><button class="mini-action" data-map="${c.id}">${esc(c.name)}</button></th><td class="match-count"><strong>${summary}</strong>${matching}</td>${facts.map(value=>`<td>${esc(value)}</td>`).join('')}</tr>`;
    }).join('')}</tbody></table></div>
  </section>`;
}
function themesView(root,state,highlight) {
  const all=state.themes;
  const {cases}=state;
  const rows=order(state.submissions,cases);
  const matrixField=state.matrixField||'Services';
  const matrix=all.map((t,i)=>({...t,i})).filter(t=>matrixField==='All'||t.field===matrixField);
  const matrixLabel=matrixField==='All'?'Themes matrix':`${matrixField} matrix`;
  const open=state.themeDetail;
  const lookup=open?all[open.theme]:null;
  const contributors=lookup?rows.filter(row=>lookup.caseIds.includes(row.caseId)&&(!open.id||row.caseId===open.id)):[];
  const heading=title('What the cases have in common','Grouped from student responses. Open a cell or theme to read the original wording.',pill(`${rows.length} of ${cases.length} submitted`));
  if (!all.length) {
    root.onclick=null;
    root.onchange=null;
    root.innerHTML=heading+'<section class="panel empty">The themes dashboard appears after the TA imports the grouped responses.</section>';
    return;
  }
  const bars=(field,cls='')=>{
    const selected=all.map((item,i)=>({...item,i})).filter(item=>item.field===field).sort((a,b)=>b.caseIds.length-a.caseIds.length||a.theme.localeCompare(b.theme));
    return `<h3>${field}</h3><div class="bars">${selected.map(t=>{
      const n=rows.filter(row=>t.caseIds.includes(row.caseId)).length;
      return `<button class="bar ${cls}" data-theme="${t.i}" type="button"><span>${esc(t.theme)}</span><strong>${n}</strong><span class="track" aria-hidden="true"><i style="width:${100*n/Math.max(1,rows.length)}%"></i></span></button>`;
    }).join('')||'<span class="muted">No imported themes.</span>'}</div>`;
  };
  root.innerHTML=heading+`<div class="theme-layout"><section class="panel inner"><div class="panel-heading matrix-heading"><div><h2>${matrixLabel}</h2><p>Open a theme or cell to read what the group wrote.</p></div><label class="field">Matrix variable<select id="matrix-variable">${[...fields,'All'].map(field=>option(field,field==='All'?'All themes':field,matrixField===field)).join('')}</select></label></div>${matrix.length?`<div class="table-wrap"><table class="data-table matrix"><thead><tr><th scope="col">Terminal</th>${matrix.map(t=>`<th scope="col">${matrixField==='All'?`<small>${t.field}</small>`:''}<button class="mini-action" data-theme="${t.i}">${esc(t.theme)}</button></th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><th scope="row">${esc(getCase(row.caseId,cases).name)}</th>${matrix.map(t=>`<td>${t.caseIds.includes(row.caseId)?`<button type="button" data-theme="${t.i}" data-id="${row.caseId}" aria-label="Read ${esc(t.theme)} for ${esc(getCase(row.caseId,cases).name)}">✓</button>`:'<span aria-label="Not reported">–</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="compact-note">✓ Reported · – Not reported in the grouping</p>`:'<p class="empty">No themes have been added for this variable.</p>'}</section><section class="panel inner"><div class="panel-heading"><h2>Advantages and disadvantages</h2><p>Number of submitted cases that mention each theme.</p></div>${bars('Advantages')}${bars('Disadvantages','negative')}</section></div>`+
    (lookup?`<section class="panel inner detail-drawer" id="theme-detail" tabindex="-1"><div class="panel-head"><h2>${esc(lookup.theme)}</h2>${button('Highlight cases on map','id="theme-map"')}</div><dl>${contributors.map(row=>`<dt>${esc(getCase(row.caseId,cases).name)}</dt><dd>${esc(row[lookup.field.toLowerCase()]||'No wording reported')}</dd>`).join('')}</dl></section>`:'');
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
  const state={submissions:[],themes:[],accepting:true,basis:'Rail route',cases:terminalCatalog()};
  let current='map',map,signature='';
  const labels=[['map','Map'],['compare','Compare'],['themes','Themes'],...(admin?[['admin','TA controls']]:[])];
  const linkMap=id=>{state.mapSelected=id;go('map');};
  const highlight=theme=>{state.highlightTheme=theme;state.mapColor='theme';state.mapSelected='';go('map');};
  function go(view) {
    current=view;
    map?.destroy();map=null;
    root.onclick=null;root.onchange=null;root.oninput=null;
    nav.innerHTML=labels.map(([id,label])=>`<button type="button" data-view="${id}" ${view===id?'aria-current="page"':''}>${label}</button>`).join('');
    if (view==='map') map=createMap(root,state,(a,b)=>{state.a=a;state.b=b;state.allCases=false;go('compare');});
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
