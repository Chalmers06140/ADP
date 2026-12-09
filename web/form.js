import {gateways,transportModes,modeCombinations,connectionModes,directions,normalizeDirection,judgments,distanceClasses} from './data.js';
import {api,copy,esc,option,choices,title,button,pill,status, getCase, terminalCatalog, publicDashboardUrl} from './ui.js';

const memory=new Map();
const randomKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
const emptyPort=()=>({name:'',km:null,mode:'Unknown',basis:'Unknown',country:'',lat:null,lon:null,via:''});
function input(label,name,value='',attr='') {return `<label class="field">${label}<input name="${name}" value="${esc(value)}" ${attr}></label>`;}
function select(label,name,items,value,placeholder) {return `<label class="field">${label}<select name="${name}" required>${choices(items,value,placeholder)}</select></label>`;}
function area(label,name,value='',max=1200,attr='') {return `<label class="field">${label}<textarea name="${name}" maxlength="${max}" ${attr}>${esc(value)}</textarea></label>`;}
function numeric(label,name,value,min,max,step='1') {return input(label,name,value,`type="number" min="${min}" max="${max}" step="${step}"`);}
function gatewayRow(port,i) {
  const index=i+1;
  const available=connectionModes(port.mode);
  return `<section class="gateway" data-port><div class="gateway-head"><strong>Seaport ${index}</strong>${i?button('Remove',`data-remove="${i}" aria-label="Remove seaport ${index}"`,'small'):''}</div>
  <div class="field-grid">${input('Seaport name','portName',port.name,'list="known-ports" maxlength="120" required placeholder="Search or enter a name"')}${numeric('Distance (km)','km',port.km,0,30000,'any')}</div>
  <fieldset class="transport-modes"><legend>Available modes</legend><div class="inline-actions">${transportModes.map(mode=>`<label><input type="checkbox" name="mode" value="${mode}" ${available.includes(mode)?'checked':''}> ${mode}</label>`).join('')}</div></fieldset>
  </section>`;
}
function getNumber(form,name) {
  const value=form.get(name);
  return value===''||value===null?null:Number(value);
}
export async function showForm(root) {
  const url=new URL(location.href);
  const linkToken=new URLSearchParams(url.hash.slice(1)).get('edit');
  if (linkToken!==null) {
    url.hash='';
    history.replaceState(history.state,'',url);
  }
  const intake=await api('/api/status');
  const catalog=terminalCatalog(intake.terminals);
  const cacheKey=`dry-port-atlas:student:${intake.epoch}:`;
  const read=id=>{try {return JSON.parse(localStorage.getItem(cacheKey+id))||memory.get(id)||(intake.epoch==='0'?JSON.parse(localStorage.getItem('dry-port-atlas:student:'+id)):null)||{};} catch {return memory.get(id)||{};}};
  const keep=(id,data)=>{memory.set(id,data);try {localStorage.setItem(cacheKey+id,JSON.stringify(data));} catch {}};
  const selection=url.searchParams.get('case')||'';
  let current=getCase(selection,catalog)?selection:'';
  let revision, message='';
  function choose(id) {
    current=id;
    revision=undefined;
    message='';
    if (getCase(id,catalog)) url.searchParams.set('case',id);
    else url.searchParams.delete('case');
    history.replaceState(history.state,'',url);
  }
  function editLink(id,token) {
    const link=new URL(location.pathname,location.origin);
    link.searchParams.set('case',id);
    link.hash=new URLSearchParams({edit:token}).toString();
    return link.href;
  }
  async function openEditor(id,editToken) {
    const editButton=root.querySelector('#edit-case');
    if (editButton) editButton.disabled=true;
    status(root.querySelector('#edit-status'),'Loading saved answers…');
    try {
      const saved=await api('/api/submission/edit',{caseId:id,editToken,epoch:intake.epoch});
      if (current!==id) return;
      const cached=read(id);
      revision=saved.revision;
      const draft=cached.revision===revision?cached.draft:saved.submission;
      keep(id,{editToken,draft,revision});
      message='';
      render();
      root.querySelector('#case-form input')?.focus();
    } catch (error) {
      if (current===id) status(root.querySelector('#edit-status'),error.message,true);
    } finally {
      if (editButton) editButton.disabled=false;
    }
  }
  const readForm=()=>{
    const form=root.querySelector('form');
    if (!form) return {};
    const data=new FormData(form);
    const val=name=>data.get(name)||'';
    const previous=read(current).draft||{};
    const gateways=[...form.querySelectorAll('[data-port]')].map((row,index)=>{
      const val=n=>row.querySelector(`[name="${n}"]`).value;
      const name=val('portName').trim(),km=val('km');
      const prior=previous.gateways?.[index];
      const retained=prior?.name===name?prior:emptyPort();
      const checked=[...row.querySelectorAll('[name="mode"]:checked')].map(input=>input.value);
      const combination=Object.entries(modeCombinations).find(([,modes])=>modes.length===checked.length&&modes.every(mode=>checked.includes(mode)));
      const mode=combination?.[0]||(retained.mode==='Multimodal'?'Multimodal':'Unknown');
      return {...retained,name,mode,basis:retained.basis||'Unknown',km:km===''?null:Number(km)};
    });
    const newTerminal=current==='new'?{...previous.newTerminal,name:val('newName'),country:val('newCountry')}:undefined;
    return {caseId:newTerminal?undefined:current,newTerminal,gateways,direction:val('direction'),distanceClass:val('distanceClass'),teu:getNumber(data,'teu'),
      services:val('services'),advantages:val('advantages'),disadvantages:val('disadvantages'),assessment:val('assessment'),why:val('why'),
      terminalPin:previous.terminalPin};
  };
  function render() {
    const cached=read(current), data=cached.draft||{}, ports=data.gateways?.length?data.gateways:[emptyPort()];
    const submitted=intake.submitted.includes(current);
    const canEdit=submitted && cached.editToken && intake.accepting;
    const editing=revision!==undefined;
    const showFields=!!current && intake.accepting && (!submitted || editing);
    root.innerHTML=title('Submit your terminal case','One person per group submits. You can edit your answers while submissions are open.',`<a class="btn" href="${publicDashboardUrl}">View public dashboard</a>`)+
      '<p class="notice">Submitted case details appear on the public dashboard.</p>'+
      (!intake.accepting?'<p class="notice">The TA has closed submissions for now.</p>':'')+
      `<div class="panel inner case-picker"><label class="field">Assigned terminal<select id="terminal-select">${option('','Choose your case',!current)}${catalog.map(c=>option(c.id,`${c.name}, ${c.country}${intake.submitted.includes(c.id)?' · submitted':''}`,c.id===current)).join('')}${option('new','Add a terminal that is missing',current==='new')}</select></label>${current?pill(editing?'Editing saved answers':submitted?'Submitted':'One entry per case'):''}</div>`+
      (!editing && canEdit?`<section class="panel inner stack">
        <h2>Submitted answers</h2>
        <div>${button('Edit answers','id="edit-case"','primary')}</div>
        <details><summary>Private edit link</summary><p class="hint">Save this link or share it only with your group. Anyone with the link can edit this response while submissions are open.</p>
        <div class="inline-actions"><label class="field">Your group’s edit link<input id="edit-link" type="url" readonly value="${esc(editLink(current,cached.editToken))}"></label>
        ${button('Copy edit link','id="copy-edit-link"')}</div></details>
      </section>`:'')+
      (submitted && !cached.editToken && intake.accepting?'<p class="notice">This case already has a response. Use your group’s edit link or the browser used to submit it. The TA can reopen the case if needed.</p>':'')+
      `<p class="status" id="edit-status" role="status">${esc(message)}</p>`+
      (showFields?`<form id="case-form">
        ${current==='new'?`<section class="panel inner case-picker"><div class="field-grid">${input('New terminal name','newName',data.newTerminal?.name,'maxlength="120" required')}${input('Country','newCountry',data.newTerminal?.country,'maxlength="80" required')}</div></section>`:''}
        <datalist id="known-ports">${gateways.map(port=>`<option value="${esc(port.name)}">${esc(port.country)}</option>`).join('')}</datalist>
        <div class="form-columns"><section class="panel inner stack" aria-labelledby="connections-title"><h2 id="connections-title">Connections and scale</h2>
          <div class="stack"><h3>Seaport(s) connected to the dry port</h3>${ports.map((p,i)=>gatewayRow(p,i)).join('')}${ports.length<8?`<div>${button('Add a seaport','id="add-gateway"')}</div>`:''}</div>
          ${select('Development direction','direction',directions,normalizeDirection(data.direction),'Select development direction')}
          ${select('Qualitative appreciation of distance','distanceClass',distanceClasses,data.distanceClass,'Select a distance class')}
          <p class="hint">Considering the reported seaport connections and the corridor context, would you describe the dry port as close, mid-range or distant?</p>
          ${numeric('Annual throughput (TEU)','teu',data.teu,0,50000000)}
          <p class="hint">Enter a whole number of TEU. Leave it blank if unavailable.</p>
        </section><section class="panel inner stack" aria-labelledby="assessment-title"><h2 id="assessment-title">Services and assessment</h2>
          ${area('Services provided','services',data.services,1200,'placeholder="One point per line"')}${area('Advantages','advantages',data.advantages,1200,'placeholder="One point per line"')}${area('Disadvantages','disadvantages',data.disadvantages,1200,'placeholder="One point per line"')}
          ${select('Based on the course material, would you classify your case terminal as a dry port?','assessment',judgments,data.assessment,'Select your assessment')}${area('Why?','why',data.why,360,'required placeholder="Give the strongest reason from your case"')}
        </section></div><div class="form-bottom"><p class="status" id="form-status" role="status"></p><div class="inline-actions">${editing?button('Close editor','id="close-editor"'):''}<button class="btn primary" type="submit">${editing?'Save changes':'Submit case'}</button></div></div></form>`:'');
  }
  root.addEventListener('change',e=>{
    if (e.target.id==='terminal-select') {choose(e.target.value);render();}
  });
  root.addEventListener('input',e=>{
    if (e.target.closest('form')) keep(current,{...read(current),draft:readForm()});
  });
  root.addEventListener('click',async e=>{
    const action=e.target.closest('button');
    if (!action) return;
    if (action.id==='edit-case') return openEditor(current,read(current).editToken);
    if (action.id==='close-editor') {
      revision=undefined;
      render();
      root.querySelector('#edit-case')?.focus();
      return;
    }
    if (action.id==='copy-edit-link') {
      const field=root.querySelector('#edit-link');
      try {
        await copy(field.value);
        status(root.querySelector('#edit-status'),'Edit link copied.');
      } catch {
        field.focus();
        field.select();
        status(root.querySelector('#edit-status'),'Copy the selected link to save it.');
      }
      return;
    }
    if (action.id!=='add-gateway' && action.dataset.remove===undefined) return;
    const draft=readForm();
    if (action.id==='add-gateway') draft.gateways.push(emptyPort());
    else {
      const i=Number(action.dataset.remove);
      draft.gateways.splice(i,1);
    }
    keep(current,{...read(current),draft});render();
  });
  root.addEventListener('submit',async e=>{
    if (e.target.id!=='case-form') return;
    e.preventDefault();
    const id=current, draft=readForm(), editToken=read(id).editToken||randomKey();
    keep(id,{...read(id),editToken,draft});
    const form=e.target, picker=root.querySelector('#terminal-select'), updating=revision!==undefined;
    form.inert=true;
    picker.disabled=true;
    status(root.querySelector('#form-status'),updating?'Saving changes…':'Submitting…');
    try {
      const result=await api('/api/submission',{...draft,editToken,epoch:intake.epoch,revision});
      const savedId=result.submission.caseId;
      if (result.terminal && !getCase(savedId,catalog)) catalog.push(result.terminal);
      keep(savedId,{editToken,draft:result.submission});
      if (id==='new') keep(id,{});
      if (!intake.submitted.includes(savedId)) intake.submitted.push(savedId);
      choose(savedId);
      message=updating?'Changes saved. The dashboard now shows your updated answers.':'Your response has been submitted.';
      render();
      root.querySelector('#edit-case')?.focus();
    } catch (error) {
      if (current===id) status(root.querySelector('#form-status'),error.message,true);
    } finally {
      form.inert=false;
      picker.disabled=false;
    }
  });
  render();
  async function openEditLink(token) {
    if (!intake.accepting) return;
    if (current && intake.submitted.includes(current)) await openEditor(current,token);
    else status(root.querySelector('#edit-status'),'The edit link does not match an active submission.',true);
  }
  window.addEventListener('hashchange',()=>{
    const token=new URLSearchParams(location.hash.slice(1)).get('edit');
    if (token===null) return;
    history.replaceState(history.state,'',url);
    openEditLink(token);
  });
  if (linkToken!==null) await openEditLink(linkToken);
}
