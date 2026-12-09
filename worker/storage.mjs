import {cases, normalizeDirection} from '../web/data.js';
import {validCase, fail, submission, terminalDetails, terminalKey} from './validation.mjs';

const readSetting='SELECT value FROM seminar_settings WHERE key = ?';
const writeSetting='INSERT INTO seminar_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value';
const epochCondition=`COALESCE((SELECT value FROM seminar_settings WHERE key = 'epoch'), '"0"') = ?`;
const intakeCondition=`COALESCE((SELECT value FROM seminar_settings WHERE key = 'accepting'), 'true') = 'true'`;
const customQuery='SELECT case_id AS id, name, country, latitude AS lat, longitude AS lon FROM custom_terminals ORDER BY name, case_id';
const rowSelect='SELECT case_id, payload, updated_at, public_visible FROM submissions';
const catalogKeys=new Set(cases.map(terminalKey));

export function setSetting(db,key,value) {
  return db.prepare(writeSetting).bind(key,JSON.stringify(value)).run();
}
function snapshot(db,{includeRows=true,publicOnly=false}={}) {
  return db.batch([
    db.prepare('SELECT key, value FROM seminar_settings'),
    db.prepare(customQuery),
    db.prepare(`${includeRows?rowSelect:'SELECT case_id FROM submissions'}${publicOnly?' WHERE public_visible = 1':''} ORDER BY case_id`)
  ]);
}
function settingsFrom(rows) {return Object.fromEntries(rows.map(row=>[row.key,JSON.parse(row.value)]));}
export async function intakeStatus(db,publicOnly=false) {
  const [settings,terminals,rows]=await snapshot(db,{includeRows:false,publicOnly});
  const {accepting=true,epoch='0'}=settingsFrom(settings.results);
  const submitted=rows.results.map(row=>row.case_id);
  return {accepting,epoch,terminals:publicOnly?terminals.results.filter(row=>submitted.includes(row.id)):terminals.results,submitted};
}
export async function dashboardData(db,publicOnly) {
  const [settings,terminals,rows]=await snapshot(db,{publicOnly});
  const {accepting=true,epoch='0',themes=[]}=settingsFrom(settings.results);
  const submissions=rows.results.map(row=>{
    const {role,year,...payload}=JSON.parse(row.payload);
    return {...payload,direction:normalizeDirection(payload.direction),updatedAt:row.updated_at,public:!!row.public_visible};
  });
  const visible=new Set(rows.results.map(row=>row.case_id));
  return {submissions,accepting,epoch,terminals:publicOnly?terminals.results.filter(row=>visible.has(row.id)):terminals.results,
    themes:themes.map(theme=>({...theme,caseIds:theme.caseIds.filter(id=>visible.has(id))})).filter(theme=>theme.caseIds.length)};
}
async function terminalCase(db,item) {
  if (item?.newTerminal && item.caseId) throw fail('Choose a listed terminal or add a new one.');
  if (item?.newTerminal) {
    const terminal=terminalDetails(item.newTerminal);
    const key=terminalKey(terminal);
    if (catalogKeys.has(key)) throw fail('That terminal is already in the list. Select it from the form.');
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    const id='added-'+Array.from(new Uint8Array(digest).slice(0,12),byte=>byte.toString(16).padStart(2,'0')).join('');
    return {caseId:id,terminal:{...terminal,id}};
  }
  if (validCase(item?.caseId)) return {caseId:item.caseId,terminal:null};
  if (typeof item?.caseId==='string' && /^added-[a-f0-9]{24}$/.test(item.caseId)) {
    const exists=await db.prepare('SELECT case_id FROM custom_terminals WHERE case_id = ?').bind(item.caseId).first();
    if (exists) return {caseId:item.caseId,terminal:null};
  }
  throw fail('Choose a listed terminal or add a new one.');
}
function assertEpoch(epoch) {
  if (typeof epoch!=='string' || (epoch!=='0' && !/^[a-f0-9-]{36}$/i.test(epoch))) throw fail('Reload the atlas before submitting.');
}
function checkEpoch(epoch,current) {
  assertEpoch(epoch);
  if (epoch!==current) throw fail('The TA reset the database. Reload the page before submitting.',409);
}
function studentToken(token) {
  if (typeof token!=='string' || !/^[a-f0-9]{64}$/.test(token)) throw fail('The edit key is missing or invalid. Open the questionnaire again.',400);
  return token;
}
async function checkIntake(db,epoch) {
  const state=await intakeStatus(db);
  checkEpoch(epoch,state.epoch);
  if (!state.accepting) throw fail('The TA has closed submissions and edits.',409);
}
export async function readStudentCase(db,data) {
  const {caseId,epoch}=data??{};
  const token=studentToken(data?.editToken);
  if (typeof caseId!=='string' || caseId.length>64) throw fail('Choose a terminal.');
  await checkIntake(db,epoch);
  const record=await db.prepare(`SELECT payload,updated_at FROM submissions
    WHERE case_id=? AND edit_token=? AND ${epochCondition} AND ${intakeCondition}`)
    .bind(caseId,token,JSON.stringify(epoch)).first();
  if (!record) {
    await checkIntake(db,epoch);
    throw fail('This edit link no longer opens a saved response. Check with your group or ask the TA to reopen the case.',404);
  }
  const {role,year,...payload}=JSON.parse(record.payload);
  return {submission:{...payload,direction:normalizeDirection(payload.direction)},revision:record.updated_at};
}
function addTerminal(db,terminal,epoch,publicSubmission) {
  const conditions=[epochCondition,publicSubmission?intakeCondition:null].filter(Boolean).join(' AND ');
  return db.prepare(`INSERT INTO custom_terminals (case_id,name,country,latitude,longitude)
    SELECT ?,?,?,?,? WHERE ${conditions} ON CONFLICT(case_id) DO NOTHING`)
    .bind(terminal.id,terminal.name,terminal.country,terminal.lat,terminal.lon,JSON.stringify(epoch));
}
function persistCase(db,data,token,epoch,student) {
  const conditions=[epochCondition,student?intakeCondition:null].filter(Boolean).join(' AND ');
  const conflict=student?`ON CONFLICT(case_id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at,public_visible=excluded.public_visible WHERE submissions.edit_token=excluded.edit_token`:'';
  return db.prepare(`INSERT INTO submissions (case_id,edit_token,payload,updated_at,public_visible)
    SELECT ?,?,?,?,1 WHERE ${conditions} ${conflict}`)
    .bind(data.caseId,token,JSON.stringify(data),new Date().toISOString(),JSON.stringify(epoch));
}
export async function saveCase(db,data) {
  const requestedEpoch=data?.epoch??'0';
  await checkIntake(db,requestedEpoch);
  const token=studentToken(data?.editToken);
  const {caseId,terminal}=await terminalCase(db,data);
  const clean=submission({...data,caseId},id=>id===caseId);
  if (data.revision!==undefined) {
    const previous=typeof data.revision==='string' && data.revision.length===24?Date.parse(data.revision):NaN;
    if (terminal || !Number.isFinite(previous) || new Date(previous).toISOString()!==data.revision) throw fail('Reopen the saved response before editing.');
    const revision=new Date(Math.max(Date.now(),previous+1)).toISOString();
    const result=await db.prepare(`UPDATE submissions SET payload=?, updated_at=?, public_visible=1
      WHERE case_id=? AND edit_token=? AND updated_at=? AND ${epochCondition} AND ${intakeCondition}`)
      .bind(JSON.stringify(clean),revision,caseId,token,data.revision,JSON.stringify(requestedEpoch)).run();
    if (!result.meta.changes) {
      await checkIntake(db,requestedEpoch);
      throw fail('This response changed or was reopened by the TA. Close the editor and open the case again to load the latest answers.',409);
    }
    return {submission:clean,terminal};
  }
  const records=[persistCase(db,clean,token,requestedEpoch,true)];
  if (terminal) records.unshift(addTerminal(db,terminal,requestedEpoch,true));
  const result=await db.batch(records);
  if (!result.at(-1).meta.changes) {
    await checkIntake(db,requestedEpoch);
    throw fail('This terminal already has a response. Use your group’s edit link or the original browser, or ask the TA to reopen the case.',409);
  }
  return {submission:clean,terminal};
}
export async function importCases(db,body) {
  const state=await intakeStatus(db);
  checkEpoch(body?.epoch,state.epoch);
  if (body.publish!==true) throw fail('Reload TA controls to import and publish to both dashboards.');
  if (!Array.isArray(body.rows)||!body.rows.length||body.rows.length>150) throw fail('Provide between one and 150 terminal responses.');
  const used=new Set(state.submitted), statements=[];
  for (const [index,row] of body.rows.entries()) {
    try {
      const {caseId,terminal}=await terminalCase(db,row);
      if (used.has(caseId)) throw fail('This terminal already has a response. Keep one row per terminal.');
      used.add(caseId);
      const clean=submission({...row,caseId},id=>id===caseId);
      if (terminal) statements.push(addTerminal(db,terminal,state.epoch,false));
      statements.push(persistCase(db,clean,crypto.randomUUID(),state.epoch,false));
    } catch (error) {
      throw fail(`Response ${index+1}: ${error.message}`);
    }
  }
  let results;
  try {results=await db.batch(statements);}
  catch (error) {
    if (/UNIQUE constraint failed: submissions/i.test(error.message)) throw fail('A terminal was submitted during import. Review the current responses and try again.',409);
    throw error;
  }
  if (!results.some(result=>result.meta.changes)) throw fail('The TA reset the database. Reload the page before importing.',409);
  return {imported:body.rows.length};
}
export async function resetAtlas(db,body) {
  if (body?.confirmation!=='RESET') throw fail('Type RESET to empty the submission database.');
  assertEpoch(body.epoch);
  const current=JSON.stringify(body.epoch), next=crypto.randomUUID();
  const [, , , record]=await db.batch([
    db.prepare(`DELETE FROM submissions WHERE ${epochCondition}`).bind(current),
    db.prepare(`DELETE FROM custom_terminals WHERE ${epochCondition}`).bind(current),
    db.prepare(`DELETE FROM seminar_settings WHERE key='themes' AND ${epochCondition}`).bind(current),
    db.prepare(`INSERT INTO seminar_settings(key,value) SELECT 'epoch',? WHERE ${epochCondition}
      ON CONFLICT(key) DO UPDATE SET value=excluded.value`).bind(JSON.stringify(next),current)
  ]);
  if (!record.meta.changes) throw fail('The database has already been reset. Reload the TA dashboard.',409);
  return {epoch:next};
}
export async function reopenCase(db,id,epoch) {
  assertEpoch(epoch);
  const state=await intakeStatus(db);
  checkEpoch(epoch,state.epoch);
  if (!state.submitted.includes(id)) throw fail('This terminal has no saved response.',404);
  const gate=JSON.stringify(epoch);
  const [deleted]=await db.batch([
    db.prepare(`DELETE FROM submissions WHERE case_id=? AND ${epochCondition}`).bind(id,gate),
    db.prepare(`UPDATE seminar_settings SET value=(SELECT json_group_array(json_object(
      'field',json_extract(theme,'$.field'),'theme',json_extract(theme,'$.theme'),'caseIds',json(ids))) FROM (
      SELECT entry.value AS theme,(SELECT json_group_array(case_id.value) FROM json_each(entry.value,'$.caseIds') AS case_id WHERE case_id.value <> ?) AS ids
      FROM json_each(seminar_settings.value) AS entry) WHERE json_array_length(ids)>0)
      WHERE key='themes' AND ${epochCondition}`).bind(id,gate)
  ]);
  if (!deleted.meta.changes) throw fail('This response changed. Reload the TA dashboard.',409);
  return {reopened:id};
}
