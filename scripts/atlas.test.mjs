import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorker} from '../worker/worker.mjs';
import {localDB} from './local-db.mjs';
import {compareCases,medianThroughput,throughputClass,rankedPairs,similarCases} from '../web/similarity.js';

const sample={epoch:'0',caseId:'metroport',direction:'Outside-in',gateways:[{name:'Tauranga',km:220,mode:'Rail',basis:'Rail route'}],mainGateway:0,assessment:'Yes',why:'Customs clearance inland',role:'Serves an inland market',services:'Customs clearance',teu:null,year:null,editToken:'a'.repeat(64)};
const testPassword='test-seminar-password';
const pagesOrigin='https://chalmers06140.github.io';
const worker=createWorker({'index.html':['text/html','Atlas']});
function fixture() {
  const env={DB:localDB(),ATLAS_TA_PASSWORD:testPassword};
  let session;
  const send=(path,body,{token,origin,method=body?'POST':'GET'}={})=>worker.fetch(new Request(`https://atlas.test${path}`,{
    method,headers:{...(token?{Authorization:`Bearer ${token}`}:{}),...(origin?{Origin:origin}:{}),...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined
  }),env);
  return async (path,body,{signedIn=false,token,origin=pagesOrigin,method}={})=>{
    if (signedIn&&!session) {
      const result=await send('/api/ta/login',{password:testPassword},{origin});
      assert.equal(result.status,200);
      session=(await result.json()).token;
    }
    return send(path,body,{token:signedIn?session:token,origin,method});
  };
}
test('TA access from GitHub Pages requires a signed session',async()=>{
  const request=fixture();
  const old=await request('/dashboard');
  assert.equal(old.status,302);
  assert.equal(old.headers.get('Location'),pagesOrigin+'/ADP/ta/');
  assert.equal((await request('/api/ta/data')).status,401);
  const preflight=await request('/api/ta/data',undefined,{method:'OPTIONS'});
  assert.equal(preflight.status,204);
  assert.match(preflight.headers.get('Access-Control-Allow-Headers'),/Authorization/);
  assert.equal((await request('/api/ta/data',undefined,{origin:'https://elsewhere.test',signedIn:false})).status,403);
  const invalid=await request('/api/ta/login',{password:'incorrect'});
  assert.equal(invalid.status,401);
  assert.equal(invalid.headers.get('Access-Control-Allow-Origin'),pagesOrigin);
  const {token}=await (await request('/api/ta/login',{password:testPassword})).json();
  const parts=token.split('.');
  parts[2]=(parts[2][0]==='A'?'B':'A')+parts[2].slice(1);
  assert.equal((await request('/api/ta/data',undefined,{token:parts.join('.')})).status,401);
  assert.equal((await request('/submit')).status,200);
  assert.equal((await request('/api/submission',sample)).status,200);
  assert.deepEqual(await (await request('/api/status')).json(),{accepting:true,epoch:'0',terminals:[],submitted:['metroport']});
  const data=await (await request('/api/ta/data',null,{signedIn:true})).json();
  assert.equal(data.submissions[0].gateways[0].country,'New Zealand');
  assert.equal(data.submissions[0].editToken,undefined);
  assert.equal(data.submissions[0].role,undefined);
});
test('repeated wrong TA passwords are rate limited',async()=>{
  const request=fixture();
  for(let i=0;i<8;i++) assert.equal((await request('/api/ta/login',{password:'incorrect'})).status,401);
  assert.equal((await request('/api/ta/login',{password:testPassword})).status,429);
});
test('a group can update its response, another browser cannot overwrite, closed intake blocks writes',async()=>{
  const request=fixture();
  assert.equal((await request('/api/submission',sample)).status,200);
  assert.equal((await request('/api/submission',{...sample,editToken:'b'.repeat(64)})).status,409);
  assert.equal((await request('/api/submission',{...sample,why:'Updated reason'})).status,200);
  assert.equal((await request('/api/ta/settings',{accepting:false},{signedIn:true})).status,200);
  assert.equal((await request('/api/submission',sample)).status,409);
});
test('themes are limited to submitted case IDs and repeated IDs are deduplicated',async()=>{
  const request=fixture();
  await request('/api/submission',sample);
  const theme={field:'Services',theme:'Customs clearance',caseIds:['metroport','metroport']};
  assert.equal((await request('/api/ta/themes',{themes:[{...theme,caseIds:['texas']}]},{signedIn:true})).status,400);
  const result=await request('/api/ta/themes',{themes:[theme]},{signedIn:true});
  assert.equal(result.status,200);assert.deepEqual((await result.json()).themes[0].caseIds,['metroport']);
});
test('new terminals publish automatically and duplicate spellings are rejected',async()=>{
  const request=fixture();
  const entry={...sample,caseId:undefined,newTerminal:{name:'Terminal Étoile',country:'France',lat:48.2,lon:2.1}};
  const first=await request('/api/submission',entry);
  assert.equal(first.status,200);
  const saved=await first.json();
  assert.match(saved.terminal.id,/^added-[a-f0-9]{24}$/);
  assert.equal((await request('/api/submission',{...entry,newTerminal:{name:'Terminal Etoile',country:'France'},editToken:'e'.repeat(64)})).status,409);
  const publicView=await (await request('/api/public-dashboard')).json();
  assert.deepEqual(publicView.terminals,[saved.terminal]);
  assert.equal(publicView.submissions[0].caseId,saved.terminal.id);
  assert.equal(publicView.submissions[0].editToken,undefined);
  assert.equal((await request('/api/ta/case?id='+saved.terminal.id+'&epoch=0',undefined,{method:'DELETE',signedIn:true})).status,200);
  const reopened=await (await request('/api/public-dashboard')).json();
  assert.equal(reopened.submissions.length,0);
});
test('import is private by default when requested, keeps originals, and rejects a bad batch intact',async()=>{
  const request=fixture();
  const row={...sample,caseId:undefined,newTerminal:{name:'Test Case',country:'Spain'}};
  const invalid=await request('/api/ta/import',{epoch:'0',publish:false,rows:[row,{...sample,caseId:'unknown'}]},{signedIn:true});
  assert.equal(invalid.status,400);
  assert.equal((await (await request('/api/ta/data',undefined,{signedIn:true})).json()).submissions.length,0);
  assert.equal((await request('/api/ta/import',{epoch:'0',publish:false,rows:[row]},{signedIn:true})).status,200);
  assert.equal((await request('/api/ta/import',{epoch:'0',publish:false,rows:[row]},{signedIn:true})).status,400);
  assert.equal((await request('/api/ta/import',{epoch:'0',publish:true,rows:[sample]},{signedIn:true})).status,200);
  const publicView=await (await request('/api/public-dashboard')).json();
  assert.equal(publicView.submissions.length,1);
  assert.equal(publicView.terminals.length,0);
  assert.equal(publicView.submissions[0].caseId,'metroport');
  assert.deepEqual((await (await request('/api/status')).json()).submitted,['metroport']);
});
test('TA reset is confirmed, clears user-created cases and invalidates drafts',async()=>{
  const request=fixture();
  assert.equal((await request('/api/submission',sample)).status,200);
  assert.equal((await request('/api/ta/themes',{themes:[{field:'Services',theme:'Customs clearance',caseIds:['metroport']}]},{signedIn:true})).status,200);
  assert.equal((await request('/api/submission',{...sample,caseId:undefined,newTerminal:{name:'Reset Case',country:'Italy'}})).status,200);
  assert.equal((await request('/api/ta/reset',{epoch:'0',confirmation:'RESET'})).status,401);
  assert.equal((await request('/api/ta/reset',{epoch:'0',confirmation:''},{signedIn:true})).status,400);
  const response=await request('/api/ta/reset',{epoch:'0',confirmation:'RESET'},{signedIn:true});
  assert.equal(response.status,200);
  const {epoch}=await response.json();
  assert.notEqual(epoch,'0');
  const dashboard=await (await request('/api/public-dashboard')).json();
  assert.deepEqual(dashboard,{submissions:[],accepting:true,epoch,terminals:[],themes:[]});
  assert.equal((await request('/api/submission',sample)).status,409);
  assert.equal((await request('/api/submission',{...sample,epoch})).status,200);
  assert.equal((await request('/api/ta/reset',{epoch:'0',confirmation:'RESET'},{signedIn:true})).status,409);
  assert.equal((await (await request('/api/public-dashboard')).json()).submissions.length,1);
});
test('annual TEU accepts whole numbers without a year and validates distance class',async()=>{
  const request=fixture();
  const data={...sample,mainGateway:undefined,year:undefined,teu:2500,distanceClass:'Mid-range'};
  for (const teu of ['2,500',-1,2.1]) assert.equal((await request('/api/submission',{...data,teu})).status,400);
  assert.equal((await request('/api/submission',{...data,distanceClass:'Far away'})).status,400);
  const response=await request('/api/submission',data);
  assert.equal(response.status,200);
  const saved=(await response.json()).submission;
  assert.equal(saved.teu,2500);
  assert.equal(saved.distanceClass,'Mid-range');
  assert.equal(saved.year,undefined);
});

test('three comparison variables use median TEU classes and student-reported distance',()=>{
  const a={...sample,teu:10000,distanceClass:'Close'};
  const b={...sample,caseId:'virginia',assessment:'No',teu:10000,distanceClass:'Distant',gateways:[{...sample.gateways[0],km:220,mode:'Road',name:'Another port'}]};
  const c={...sample,caseId:'greer',assessment:'No',teu:21000,distanceClass:'Distant'};
  const d={...sample,caseId:'tmz',direction:'Both',assessment:'Yes',teu:10000,distanceClass:'Close',gateways:[{...sample.gateways[0],km:2,mode:'Rail + road'}],advantages:'Other theme',disadvantages:'Other drawback'};
  const rows=[a,b,c,d];
  const median=medianThroughput(rows);
  assert.equal(median,10000);
  assert.equal(medianThroughput([a,c]),15500);
  assert.equal(medianThroughput([sample]),null);
  assert.equal(throughputClass(b.teu,median),'At or below median');
  assert.equal(throughputClass(c.teu,median),'Above median');
  assert.deepEqual(compareCases(a,d,median).same,['Qualitative distance','Annual TEU class','Is it a dry-port?']);
  assert.deepEqual(compareCases(a,c,median).same,[]);
  assert.equal(rankedPairs(rows,median).length,6);
  assert.deepEqual(rankedPairs(rows,median)[0],{left:a.caseId,right:d.caseId,...compareCases(a,d,median)});
  assert.equal(similarCases(a,rows,median)[0].caseId,d.caseId);
  assert.equal(compareCases(a,sample,median).compared,1);
  assert.equal(rankedPairs([a,sample],median).length,0);
});

test('mode access uses only identified modes from every connection',()=>{
  const entry={gateways:[{mode:'Unknown'},{mode:'Road + inland waterway'},{mode:'Rail'},{mode:'Multimodal'}]};
  assert.deepEqual(reportedModes(entry),['Rail','Road','Inland waterway']);
  assert.deepEqual(reportedModes({gateways:[{mode:'Multimodal'}]}),[]);
});

import {parseWorksheet} from '../web/import.js';
import {cases,reportedModes} from '../web/data.js';
test('Excel import maps known and new terminals and gives a row error for missing fields',()=>{
  const headings=['Case ID','Terminal','Country','Seaport','Distance (km)','Gateway mode','Annual throughput (TEU)','Year','Qualitative appreciation of distance'];
  const parsed=parseWorksheet([headings,['metroport','','','Tauranga',231,'Rail','2,500',2024,'Close'],['','A new port','Spain','Barcelona',400,'Road',null,null]],cases);
  assert.equal(parsed[0].data.caseId,'metroport');
  assert.equal(parsed[0].data.teu,2500);
  assert.equal(parsed[0].data.distanceClass,'Close');
  assert.equal(parsed[0].data.year,undefined);
  assert.equal(parsed[1].data.newTerminal.name,'A new port');
  assert.throws(()=>parseWorksheet([headings,['','A new port','','Barcelona']],cases),/Excel row 2/);
  assert.throws(()=>parseWorksheet([headings,['metroport','','','Tauranga',231,'Rail','2.5']],cases),/Annual TEU must be a whole number/);
});
