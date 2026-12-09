import {taLogin, validTaSession} from './auth.mjs';
import {fail, groupings} from './validation.mjs';
import {setSetting, intakeStatus, dashboardData, saveCase, readStudentCase, importCases, resetAtlas, reopenCase} from './storage.mjs';

const githubOrigin='https://chalmers06140.github.io';
const taPage=`${githubOrigin}/ADP/ta/`;
const security={
  'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'same-origin',
  'X-Frame-Options':'DENY', 'X-Robots-Tag':'noindex, nofollow',
  'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};
function reply(body,status=200,extra={}) {
  return new Response(JSON.stringify(body),{status,headers:{...security,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra}});
}
function acceptedOrigin(request,url) {
  const origin=request.headers.get('Origin');
  if (origin && origin!==url.origin && origin!==githubOrigin) throw fail('Use the seminar submission page.',403);
  return origin===githubOrigin?{'Access-Control-Allow-Origin':githubOrigin,Vary:'Origin'}:{};
}
async function readJson(request,limit=65_536) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw fail('Submit JSON data.',415);
  if (!request.body) throw fail('A request body is required.');
  const reader=request.body.getReader(), decoder=new TextDecoder();
  let length=0, body='';
  for (;;) {
    const {value,done}=await reader.read();
    if (done) break;
    length+=value.byteLength;
    if (length>limit) {await reader.cancel(); throw fail('This submission is too long.',413);}
    body+=decoder.decode(value,{stream:true});
  }
  try {return JSON.parse(body+decoder.decode());} catch {throw fail('The request could not be read.');}
}
export function createWorker(assets) {
  return {async fetch(request,env) {
    const url=new URL(request.url), path=url.pathname.replace(/\/$/,'')||'/';
    const method=request.method;
    let cors={};
    try {
      if (path==='/health') return reply({ok:true});
      if (path.startsWith('/assets/') && (method==='GET'||method==='HEAD')) {
        const asset=assets[path.slice(8)];
        if (!Array.isArray(asset)) return new Response('Not found',{status:404});
        return new Response(method==='HEAD'?null:asset[1],{headers:{...security,'Content-Type':asset[0],'Cache-Control':'public, max-age=300'}});
      }
      if (['/api/status','/api/submission','/api/submission/edit','/api/public-dashboard'].includes(path)) {
        cors=acceptedOrigin(request,url);
        if (method==='OPTIONS' && cors['Access-Control-Allow-Origin']) return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});
        if (path==='/api/status' && method==='GET') return reply(await intakeStatus(env.DB,true),200,cors);
        if (path==='/api/public-dashboard' && method==='GET') return reply(await dashboardData(env.DB,true),200,cors);
        if (path==='/api/submission' && method==='POST') return reply(await saveCase(env.DB,await readJson(request)),200,cors);
        if (path==='/api/submission/edit' && method==='POST') return reply(await readStudentCase(env.DB,await readJson(request,4096)),200,cors);
        return reply({error:'Method not allowed.'},405,cors);
      }
      if (path.startsWith('/api/ta/')) {
        cors=acceptedOrigin(request,url);
        if (method==='OPTIONS' && cors['Access-Control-Allow-Origin']) {
          return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'GET, POST, DELETE, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization'}});
        }
        if (path==='/api/ta/login' && method==='POST') {
          const body=await readJson(request,4096);
          return reply(await taLogin(request,env,body?.password),200,cors);
        }
        if (!await validTaSession(request,env)) return reply({error:'Sign in with the TA password.'},401,cors);
        if (path==='/api/ta/data' && method==='GET') return reply(await dashboardData(env.DB,false),200,cors);
        if (path==='/api/ta/settings' && method==='POST') {
          const body=await readJson(request);
          if (typeof body?.accepting!=='boolean') throw fail('Choose whether to accept submissions.');
          await setSetting(env.DB,'accepting',body.accepting);
          return reply({accepting:body.accepting},200,cors);
        }
        if (path==='/api/ta/themes' && method==='POST') {
          const {themes}=await readJson(request);
          const {results}=await env.DB.prepare('SELECT case_id FROM submissions').all();
          const clean=groupings(themes,results.map(r=>r.case_id));
          await setSetting(env.DB,'themes',clean);
          return reply({themes:clean},200,cors);
        }
        if (path==='/api/ta/import' && method==='POST') return reply(await importCases(env.DB,await readJson(request,1_000_000)),200,cors);
        if (path==='/api/ta/reset' && method==='POST') return reply(await resetAtlas(env.DB,await readJson(request)),200,cors);
        if (path==='/api/ta/case' && method==='DELETE') return reply(await reopenCase(env.DB,url.searchParams.get('id'),url.searchParams.get('epoch')),200,cors);
        return reply({error:'Unknown dashboard request.'},404,cors);
      }
      if ((method==='GET'||method==='HEAD') && path==='/dashboard') {
        return new Response(null,{status:302,headers:{...security,Location:taPage,'Cache-Control':'no-store'}});
      }
      if ((method==='GET'||method==='HEAD') && ['/','/submit','/results','/ta'].includes(path)) {
        return new Response(method==='HEAD'?null:assets['index.html'][1],{headers:{...security,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
      }
      return new Response('Not found',{status:404,headers:security});
    } catch (error) {
      if (!error.status) console.error('Atlas request failed',path,error.message);
      return reply({error:error.status?error.message:'The atlas could not process this request. Please try again.'},error.status||500,cors);
    }
  }};
}
