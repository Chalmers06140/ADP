import {fail} from './validation.mjs';

const sessionSeconds=8*60*60;
const attemptWindow=15*60;
const attemptLimit=8;
const authText=new TextEncoder();
const encodeTag=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decodeTag=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),char=>char.charCodeAt(0));
const authKey=(value,usages)=>crypto.subtle.importKey('raw',authText.encode(value),{name:'HMAC',hash:'SHA-256'},false,usages);
const sessionPayload=value=>authText.encode(`dry-port-atlas-session:${value}`);

export async function taLogin(request,env,password) {
  if (!env.ATLAS_TA_PASSWORD) throw fail('TA sign-in is unavailable.',503);
  if (typeof password!=='string'||!password||password.length>256) throw fail('Enter the TA password.',400);
  const now=Math.floor(Date.now()/1000);
  const client=request.headers.get('CF-Connecting-IP')||'unknown';
  const clientKey=encodeTag(await crypto.subtle.digest('SHA-256',authText.encode(client)));
  const window=now-now%attemptWindow;
  const attempt=await env.DB.prepare(
    `INSERT INTO ta_login_attempts (client_key,window_start,attempts) VALUES (?,?,1)
     ON CONFLICT(client_key) DO UPDATE SET window_start=excluded.window_start,
       attempts=CASE WHEN ta_login_attempts.window_start=excluded.window_start THEN min(ta_login_attempts.attempts+1,?) ELSE 1 END
     RETURNING attempts`
  ).bind(clientKey,window,attemptLimit+1).first();
  if (attempt.attempts>attemptLimit) throw fail('Too many sign-in attempts. Try again in 15 minutes.',429);

  const key=await authKey(env.ATLAS_TA_PASSWORD,['verify','sign']);
  const challenge=authText.encode('dry-port-atlas-password-check');
  const given=await crypto.subtle.sign('HMAC',await authKey(password,['sign']),challenge);
  if (!await crypto.subtle.verify('HMAC',key,given,challenge)) throw fail('Incorrect TA password.',401);
  await env.DB.prepare('DELETE FROM ta_login_attempts WHERE client_key=? OR window_start<?').bind(clientKey,window).run();
  const expiresAt=now+sessionSeconds;
  const payload=`${expiresAt}.${encodeTag(crypto.getRandomValues(new Uint8Array(16)))}`;
  return {token:`${payload}.${encodeTag(await crypto.subtle.sign('HMAC',key,sessionPayload(payload)))}`,expiresAt};
}

export async function validTaSession(request,env) {
  const match=/^Bearer (\d{10})\.([\w-]{22})\.([\w-]{43})$/.exec(request.headers.get('Authorization')||'');
  if (!match||!env.ATLAS_TA_PASSWORD||Number(match[1])<=Date.now()/1000) return false;
  const key=await authKey(env.ATLAS_TA_PASSWORD,['verify']);
  return crypto.subtle.verify('HMAC',key,decodeTag(match[3]),sessionPayload(`${match[1]}.${match[2]}`));
}
