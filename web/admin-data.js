import {api,button,esc,status} from './ui.js';
import {readWorkbook,downloadTemplate} from './import.js';

export const dataControls=`<div class="admin-layout admin-intake"><section class="panel inner stack" id="excel-controls">
  <div class="panel-heading"><h2>Import Excel responses</h2><p>Preview a workbook before adding one response per terminal. Existing responses are kept.</p></div>
  <div class="inline-actions">${button('Download Excel template','id="excel-template"','small')}</div>
  <label class="field">Excel workbook<input id="excel-file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
  <div id="excel-preview" aria-live="polite"></div>
  <label><input id="excel-public" type="checkbox"> Show imported responses on the public dashboard</label>
  <div>${button('Import workbook','id="excel-import" disabled','primary')}</div>
  <p id="excel-status" class="status" role="status"></p></section>
  <section class="panel inner stack" id="reset-controls"><div class="panel-heading"><h2>Reset submissions</h2><p>Delete all responses, added terminals and groupings. The preset terminal list stays available.</p></div>
    <label class="field">Type RESET to confirm<input id="reset-confirmation" type="text" autocomplete="off" spellcheck="false" placeholder="RESET" maxlength="5"></label>
    <div>${button('Empty database','id="reset-database" disabled','danger')}</div>
    <p id="reset-status" class="status" role="status"></p>
  </section></div>`;

export function bindDataControls(root,state,refresh,go) {
  const file=root.querySelector('#excel-file'), notice=root.querySelector('#excel-status'), preview=root.querySelector('#excel-preview');
  const importButton=root.querySelector('#excel-import'), resetText=root.querySelector('#reset-confirmation');
  const resetButton=root.querySelector('#reset-database'), resetNotice=root.querySelector('#reset-status');
  let staged=null;
  file.onchange=async()=>{
    const selection=file.files[0];
    staged=null;importButton.disabled=true;preview.replaceChildren();
    if (!selection) {status(notice,'');return;}
    status(notice,'Reading workbook…');
    try {
      const parsed=await readWorkbook(selection,state.cases);
      if (file.files[0]!==selection||!root.contains(file)) return;
      staged=parsed;
      preview.innerHTML=`<details open><summary>${parsed.length} terminal responses ready to review</summary><ul>${parsed.map(row=>`<li>${esc(row.label)} · ${esc(row.data.gateways[0].name)}${row.data.newTerminal?' · New terminal':''}</li>`).join('')}</ul></details>`;
      importButton.disabled=false;status(notice,'');
    } catch (error) {
      if (file.files[0]===selection) status(notice,error.message,true);
    }
  };
  root.querySelector('#excel-template').onclick=()=>downloadTemplate().catch(error=>status(notice,error.message,true));
  importButton.onclick=async()=>{
    if (!staged) return;
    importButton.disabled=true;file.disabled=true;
    const publish=root.querySelector('#excel-public').checked;
    try {
      const result=await api('/api/ta/import',{epoch:state.epoch,publish,rows:staged.map(row=>row.data)});
      await refresh(false);go('admin');
      status(root.querySelector('#excel-status'),`${result.imported} responses imported. ${publish?'Visible on the public dashboard.':'Visible to the TA only.'}`);
    } catch (error) {
      importButton.disabled=false;file.disabled=false;status(notice,error.message,true);
    }
  };
  resetText.oninput=()=>{resetButton.disabled=resetText.value!=='RESET';};
  resetButton.onclick=async()=>{
    if (resetText.value!=='RESET') return;
    resetButton.disabled=true;
    try {
      await api('/api/ta/reset',{epoch:state.epoch,confirmation:resetText.value});
      state.importText=undefined;state.highlightTheme=null;state.mapColor='submissions';
      await refresh(false);go('admin');
      status(root.querySelector('#reset-status'),'Database emptied. The preset terminal list is ready to use.');
    } catch (error) {
      resetButton.disabled=false;status(resetNotice,error.message,true);
    }
  };
}
