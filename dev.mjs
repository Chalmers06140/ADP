import {createServer} from 'node:http';
import {spawnSync} from 'node:child_process';
import {localDB} from './local-db.mjs';
const built=spawnSync(process.execPath,['scripts/build.mjs'],{stdio:'inherit'});
if (built.status!==0) process.exit(built.status||1);
const {default:worker}=await import('../dist/server/index.js');
const env={DB:localDB(),ATLAS_TA_PASSWORD:process.env.ATLAS_TA_PASSWORD||'local-atlas'};
const port=Number(process.env.ATLAS_PORT||4177);
createServer(async (req,res)=>{
  const chunks=[];
  for await (const chunk of req) chunks.push(chunk);
  const headers=new Headers(req.headers);
  const response=await worker.fetch(new Request(`http://127.0.0.1:${port}${req.url}`,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined}),env);
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port,'127.0.0.1',()=>console.log(`Dry Port Atlas local preview: http://127.0.0.1:${port}`));
