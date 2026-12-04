import {validCase, fail, submission, groupings} from './validation.mjs';

const githubOrigin='https://chalmers06140.github.io';
const ownerPath='/dashboard';
const security={
  'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'same-origin',
  'X-Frame-Options':'DENY', 'X-Robots-Tag':'noindex, nofollow',
  'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};
function isOwner(request,env) {
  const email=request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  return !!request.headers.get('oai-authenticated-user-id') && !!email && email===env.ATLAS_TA_EMAIL?.trim().toLowerCase();
}
function reply(body,status=200,extra={}) {
  return new Response(JSON.stringify(body),{status,headers:{...security,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra}});
}
function acceptedOrigin(request,url) {
  const origin=request.headers.get('Origin');
  if (origin && origin!==url.origin && origin!==githubOrigin) throw fail('Use the seminar submission page.',403);
  return origin===githubOrigin?{'Access-Control-Allow-Origin':githubOrigin,Vary:'Origin'}:{};
}
async function readJson(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw fail('Submit JSON data.',415);
  if (!request.body) throw fail('A request body is required.');
  const reader=request.body.getReader(), decoder=new TextDecoder();
  let length=0, body='';
  for (;;) {
    const {value,done}=await reader.read();
    if (done) break;
    length+=value.byteLength;
    if (length>65_536) {await reader.cancel(); throw fail('This submission is too long.',413);}
    body+=decoder.decode(value,{stream:true});
  }
  try {return JSON.parse(body+decoder.decode());} catch {throw fail('The request could not be read.');}
}
async function getSetting(db,key,fallback) {
  const row=await db.prepare('SELECT value FROM seminar_settings WHERE key = ?').bind(key).first();
  return row?JSON.parse(row.value):fallback;
}
function setSetting(db,key,value) {
  return db.prepare('INSERT INTO seminar_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key,JSON.stringify(value)).run();
}
async function allSubmissions(db) {
  const {results}=await db.prepare('SELECT payload, updated_at FROM submissions ORDER BY case_id').all();
  return results.map(r=>({...JSON.parse(r.payload),updatedAt:r.updated_at}));
}
async function saveCase(db,data) {
  const clean=submission(data);
  const token=data.editToken;
  if (typeof token!=='string' || !/^[a-f0-9]{64}$/.test(token)) throw fail('Could not verify the submission browser. Reload the page and try again.');
  const result=await db.prepare(`INSERT INTO submissions (case_id, edit_token, payload, updated_at)
    SELECT ?, ?, ?, ? WHERE COALESCE((SELECT value FROM seminar_settings WHERE key = 'accepting'), 'true') = 'true'
    ON CONFLICT(case_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
    WHERE submissions.edit_token = excluded.edit_token`)
    .bind(clean.caseId,token,JSON.stringify(clean),new Date().toISOString()).run();
  if (!result.meta.changes) {
    if (!await getSetting(db,'accepting',true)) throw fail('The TA has closed submissions.',409);
    throw fail('This terminal already has a response. Edit it from the original browser, or ask the TA to reopen the case.',409);
  }
  return clean;
}
export function createWorker(assets) {
  return {async fetch(request,env) {
    const url=new URL(request.url), path=url.pathname.replace(/\/$/,'')||'/';
    const method=request.method;
    const owner=isOwner(request,env);
    let cors={};
    try {
      if (path==='/health') return reply({ok:true});
      if (path.startsWith('/assets/') && (method==='GET'||method==='HEAD')) {
        const asset=assets[path.slice(8)];
        if (!Array.isArray(asset)) return new Response('Not found',{status:404});
        return new Response(method==='HEAD'?null:asset[1],{headers:{...security,'Content-Type':asset[0],'Cache-Control':'public, max-age=300'}});
      }
      if (path==='/api/status' || path==='/api/submission') {
        cors=acceptedOrigin(request,url);
        if (method==='OPTIONS' && cors['Access-Control-Allow-Origin']) return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});
        if (path==='/api/status' && method==='GET') {
          const {results}=await env.DB.prepare('SELECT case_id FROM submissions').all();
          return reply({accepting:await getSetting(env.DB,'accepting',true),submitted:results.map(r=>r.case_id)},200,cors);
        }
        if (path==='/api/submission' && method==='POST') return reply({submission:await saveCase(env.DB,await readJson(request))},200,cors);
        return reply({error:'Method not allowed.'},405,cors);
      }
      if (path.startsWith('/api/ta/')) {
        if (!owner) return reply({error:'Sign in with the TA account to view seminar responses.'},403);
        if (method!=='GET' && request.headers.get('Origin') && request.headers.get('Origin')!==url.origin) throw fail('Use the TA dashboard.',403);
        if (path==='/api/ta/data' && method==='GET') return reply({submissions:await allSubmissions(env.DB),themes:await getSetting(env.DB,'themes',[]),accepting:await getSetting(env.DB,'accepting',true)});
        if (path==='/api/ta/settings' && method==='POST') {
          const body=await readJson(request);
          if (typeof body?.accepting!=='boolean') throw fail('Choose whether to accept submissions.');
          await setSetting(env.DB,'accepting',body.accepting);
          return reply({accepting:body.accepting});
        }
        if (path==='/api/ta/themes' && method==='POST') {
          const {themes}=await readJson(request);
          const {results}=await env.DB.prepare('SELECT case_id FROM submissions').all();
          const clean=groupings(themes,results.map(r=>r.case_id));
          await setSetting(env.DB,'themes',clean);
          return reply({themes:clean});
        }
        if (path==='/api/ta/case' && method==='DELETE') {
          const id=url.searchParams.get('id');
          if (!validCase(id)) throw fail('Choose an assigned terminal.');
          await env.DB.prepare('DELETE FROM submissions WHERE case_id = ?').bind(id).run();
          return reply({reopened:id});
        }
        return reply({error:'Unknown dashboard request.'},404);
      }
      if ((method==='GET'||method==='HEAD') && ['/','/submit',ownerPath].includes(path)) {
        if (path===ownerPath && !owner) {
          if (!request.headers.get('oai-authenticated-user-id')) {
            return new Response(null,{status:302,headers:{...security,Location:'/signin-with-chatgpt?return_to=%2Fdashboard','Cache-Control':'no-store'}});
          }
          return new Response('This dashboard is available to the seminar TA. Sign out and use the ChatGPT account that published the site.',{status:403,headers:{...security,'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
        }
        return new Response(method==='HEAD'?null:assets['index.html'][1],{headers:{...security,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
      }
      return new Response('Not found',{status:404,headers:security});
    } catch (error) {
      if (!error.status) console.error('Atlas request failed',path,error.message);
      return reply({error:error.status?error.message:'The atlas could not process this request. Please try again.'},error.status||500,cors);
    }
  }};
}
