import {gateways,modes,bases,directions,judgments} from './data.js';
import {api,esc,option,choices,title,button,pill,status, getCase, terminalCatalog, publicDashboardUrl} from './ui.js';

const memory=new Map();
const randomKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
const emptyPort=()=>({name:'',km:null,mode:'',basis:'',country:'',lat:null,lon:null,via:''});
function input(label,name,value='',attr='') {return `<label class="field">${label}<input name="${name}" value="${esc(value)}" ${attr}></label>`;}
function select(label,name,items,value,placeholder) {return `<label class="field">${label}<select name="${name}" required>${choices(items,value,placeholder)}</select></label>`;}
function area(label,name,value='',max=1200,attr='') {return `<label class="field">${label}<textarea name="${name}" maxlength="${max}" ${attr}>${esc(value)}</textarea></label>`;}
function numeric(label,name,value,min,max,step='1') {return input(label,name,value,`type="number" min="${min}" max="${max}" step="${step}"`);}
function locationFields(prefix,pin) {return numeric('Latitude',`${prefix}lat`,pin?.lat,-90,90,'any')+numeric('Longitude',`${prefix}lon`,pin?.lon,-180,180,'any');}
function gatewayRow(port,i,main) {
  const index=i+1;
  return `<section class="gateway" data-port><div class="gateway-head"><strong>Seaport ${index}</strong><label><input type="radio" name="mainGateway" value="${i}" ${main===i?'checked':''} aria-label="Use seaport ${index} as main gateway"> Main gateway</label>${i?button('Remove',`data-remove="${i}" aria-label="Remove seaport ${index}"`,'small'):''}</div>
  <div class="field-grid">${input('Seaport name','portName',port.name,'list="known-ports" maxlength="120" required placeholder="Search or enter a name"')}${numeric('Distance (km)','km',port.km,0,30000,'any')}${select('Gateway mode','mode',modes,port.mode,'Select mode')}${select('Distance basis','basis',bases,port.basis,'Select basis')}</div>
  <details${port.via?' open':''}><summary>Optional corridor details</summary><div class="field-grid">${input('Gateway country','country',port.country,'maxlength="80"')}${input('Border crossing or transfer point','via',port.via,'maxlength="120"')}${locationFields('port',port)}</div></details></section>`;
}
function getNumber(form,name) {
  const value=form.get(name);
  return value===''||value===null?null:Number(value);
}
export async function showForm(root) {
  const intake=await api('/api/status');
  const catalog=terminalCatalog(intake.terminals);
  const cacheKey=`dry-port-atlas:student:${intake.epoch}:`;
  const read=id=>{try {return JSON.parse(localStorage.getItem(cacheKey+id))||memory.get(id)||(intake.epoch==='0'?JSON.parse(localStorage.getItem('dry-port-atlas:student:'+id)):null)||{};} catch {return memory.get(id)||{};}};
  const keep=(id,data)=>{memory.set(id,data);try {localStorage.setItem(cacheKey+id,JSON.stringify(data));} catch {}};
  const selection=new URLSearchParams(location.search).get('case')||'';
  let current=getCase(selection,catalog)?selection:'';
  const readForm=()=>{
    const form=root.querySelector('form');
    if (!form) return {};
    const data=new FormData(form);
    const val=name=>data.get(name)||'';
    const gateways=[...form.querySelectorAll('[data-port]')].map(row=>{
      const val=n=>row.querySelector(`[name="${n}"]`).value;
      const num=n=>val(n)===''?null:Number(val(n));
      return {name:val('portName'),mode:val('mode'),basis:val('basis'),km:num('km'),country:val('country'),via:val('via'),lat:num('portlat'),lon:num('portlon')};
    });
    const newTerminal=current==='new'?{name:val('newName'),country:val('newCountry'),lat:getNumber(data,'terminallat'),lon:getNumber(data,'terminallon')}:undefined;
    return {caseId:newTerminal?undefined:current,newTerminal,gateways,mainGateway:getNumber(data,'mainGateway')??0,direction:val('direction'),teu:getNumber(data,'teu'),year:getNumber(data,'year'),
      services:val('services'),advantages:val('advantages'),disadvantages:val('disadvantages'),role:val('role'),assessment:val('assessment'),why:val('why'),
      terminalPin:{lat:getNumber(data,'terminallat'),lon:getNumber(data,'terminallon')}};
  };
  function render() {
    const cached=read(current), data=cached.draft||{}, ports=data.gateways?.length?data.gateways:[emptyPort()];
    const locked=!!current && intake.submitted.includes(current) && !cached.editToken;
    const edit=!!current && !locked && intake.accepting;
    root.innerHTML=title('Submit your terminal case','One person per group submits. Use your report to fill in the fields below.',`<a class="btn" href="${publicDashboardUrl}">View public dashboard</a>`)+
      '<p class="notice">Submitted case details appear on the public dashboard. Keep names, email addresses and confidential information out of your answers.</p>'+
      (!intake.accepting?'<p class="notice">The TA has closed submissions for now.</p>':'')+
      `<div class="panel inner case-picker"><label class="field">Assigned terminal<select id="terminal-select">${option('','Choose your case',!current)}${catalog.map(c=>option(c.id,`${c.name}, ${c.country}${intake.submitted.includes(c.id)?' · submitted':''}`,c.id===current)).join('')}${option('new','Add a terminal that is missing',current==='new')}</select></label>${current?pill(locked?'Already submitted':cached.saved?'Submitted · editable here':'One entry per case',locked?'neutral':''):''}</div>`+
      (locked?'<p class="notice">This case has already been submitted. Use the original browser to edit it, or ask the TA to reopen it.</p>':'')+
      (edit?`<form id="case-form">
        ${current==='new'?`<section class="panel inner case-picker"><div class="field-grid">${input('New terminal name','newName',data.newTerminal?.name,'maxlength="120" required')}${input('Country','newCountry',data.newTerminal?.country,'maxlength="80" required')}</div></section>`:''}
        <datalist id="known-ports">${gateways.map(port=>`<option value="${esc(port.name)}">${esc(port.country)}</option>`).join('')}</datalist>
        <div class="form-columns"><section class="panel inner stack" aria-labelledby="connections-title"><h2 id="connections-title">Connections and scale</h2>
          <div class="stack">${ports.map((p,i)=>gatewayRow(p,i,data.mainGateway??0)).join('')}${ports.length<8?`<div>${button('Add a seaport','id="add-gateway"')}</div>`:''}</div>
          ${select('Development direction','direction',directions,data.direction,'Select development direction')}
          <div class="field-grid">${numeric('Annual throughput (TEU)','teu',data.teu,0,50000000)}${numeric('Reporting year','year',data.year,1900,new Date().getFullYear()+1)}</div>
          <p class="hint">Enter reported throughput and its year. Leave both blank if unavailable.</p>
          <details class="coords"${current==='texas'||current==='new'?' open':''}><summary>${current==='texas'?'Add the Texas terminal location if known':'Optional terminal coordinates'}</summary><div class="field-grid">${locationFields('terminal',data.terminalPin)}</div></details>
        </section><section class="panel inner stack" aria-labelledby="assessment-title"><h2 id="assessment-title">Services and assessment</h2>
          ${area('Services provided','services',data.services,1200,'placeholder="One point per line"')}${area('Advantages','advantages',data.advantages,1200,'placeholder="One point per line"')}${area('Disadvantages','disadvantages',data.disadvantages,1200,'placeholder="One point per line"')}
          ${area('What does the terminal do for this corridor?','role',data.role,260,'required placeholder="Describe its role in one sentence"')}
          ${select('Is it a dry port?','assessment',judgments,data.assessment,'Select your assessment')}${area('Why?','why',data.why,360,'required placeholder="Give the strongest reason from your case"')}
        </section></div><div class="form-bottom"><p class="status" id="form-status" role="status">${cached.saved?'Your response has been submitted. You can update it on this device.':''}</p><button class="btn primary" type="submit">${cached.saved?'Update case':'Submit case'}</button></div></form>`:'');
  }
  root.addEventListener('change',e=>{
    if (e.target.id==='terminal-select') {current=e.target.value;render();}
  });
  root.addEventListener('input',e=>{
    if (e.target.closest('form')) keep(current,{...read(current),draft:readForm()});
  });
  root.addEventListener('click',e=>{
    const action=e.target.closest('button');
    if (!action || (action.id!=='add-gateway' && action.dataset.remove===undefined)) return;
    const draft=readForm();
    if (action.id==='add-gateway') draft.gateways.push(emptyPort());
    else {
      const i=Number(action.dataset.remove);
      draft.gateways.splice(i,1);
      if (draft.mainGateway===i) draft.mainGateway=0;
      else if (draft.mainGateway>i) draft.mainGateway-=1;
    }
    keep(current,{...read(current),draft});render();
  });
  root.addEventListener('submit',async e=>{
    if (e.target.id!=='case-form') return;
    e.preventDefault();
    const id=current, draft=readForm(), editToken=read(id).editToken||randomKey();
    keep(id,{...read(id),editToken,draft});
    e.submitter.disabled=true; status(root.querySelector('#form-status'),'Submitting…');
    try {
      const result=await api('/api/submission',{...draft,editToken,epoch:intake.epoch});
      const savedId=result.submission.caseId;
      if (result.terminal && !getCase(savedId,catalog)) catalog.push(result.terminal);
      keep(savedId,{editToken,draft:result.submission,saved:true});
      if (id==='new') keep(id,{});
      if (!intake.submitted.includes(savedId)) intake.submitted.push(savedId);
      if (current===id) {current=savedId;render();root.querySelector('#form-status')?.scrollIntoView({block:'nearest'});}
    } catch (error) {
      if (current===id) status(root.querySelector('#form-status'),error.message,true);
    } finally {e.submitter.disabled=false;}
  });
  render();
}
