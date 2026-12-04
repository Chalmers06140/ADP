import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorker} from '../worker/worker.mjs';
import {localDB} from './local-db.mjs';
import {compareProfile,countMatches,matches} from '../web/similarity.js';

const sample={epoch:'0',caseId:'metroport',direction:'Outside-in',gateways:[{name:'Tauranga',km:220,mode:'Rail',basis:'Rail route'}],mainGateway:0,assessment:'Yes',why:'Customs clearance inland',role:'Serves an inland market',services:'Customs clearance',teu:null,year:null,editToken:'a'.repeat(64)};
const worker=createWorker({'index.html':['text/html','Atlas']});
function fixture() {
  const env={DB:localDB(),ATLAS_TA_EMAIL:'teacher@example.test'};
  return (path,body,{owner=false,method=body?'POST':'GET'}={})=>worker.fetch(new Request(`https://atlas.test${path}`,{method,headers:{...(owner?{'oai-authenticated-user-id':'verified-user','oai-authenticated-user-email':'teacher@example.test'}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}),env);
}
test('owner-only access keeps student responses out of unauthenticated responses',async()=>{
  const request=fixture();
  assert.equal((await request('/dashboard')).status,302);
  assert.equal((await request('/api/ta/data')).status,403);
  assert.equal((await request('/dashboard',null,{owner:true})).status,200);
  assert.equal((await request('/submit')).status,200);
  assert.equal((await request('/api/submission',sample)).status,200);
  assert.deepEqual(await (await request('/api/status')).json(),{accepting:true,epoch:'0',terminals:[],submitted:['metroport']});
  const data=await (await request('/api/ta/data',null,{owner:true})).json();
  assert.equal(data.submissions[0].gateways[0].country,'New Zealand');
  assert.equal(data.submissions[0].editToken,undefined);
});
test('a group can update its response, another browser cannot overwrite, closed intake blocks writes',async()=>{
  const request=fixture();
  assert.equal((await request('/api/submission',sample)).status,200);
  assert.equal((await request('/api/submission',{...sample,editToken:'b'.repeat(64)})).status,409);
  assert.equal((await request('/api/submission',{...sample,role:'Updated role'})).status,200);
  assert.equal((await request('/api/ta/settings',{accepting:false},{owner:true})).status,200);
  assert.equal((await request('/api/submission',sample)).status,409);
});
test('themes are limited to submitted case IDs and repeated IDs are deduplicated',async()=>{
  const request=fixture();
  await request('/api/submission',sample);
  const theme={field:'Services',theme:'Customs clearance',caseIds:['metroport','metroport']};
  assert.equal((await request('/api/ta/themes',{themes:[{...theme,caseIds:['texas']}]},{owner:true})).status,400);
  const result=await request('/api/ta/themes',{themes:[theme]},{owner:true});
  assert.equal(result.status,200);assert.deepEqual((await result.json()).themes[0].caseIds,['metroport']);
});
test('distances on different bases do not enter the similarity score',()=>{
  const a=sample,b={...sample,gateways:[{...sample.gateways[0],basis:'Straight line',km:5}]};
  assert.equal(compareProfile(a,b,[],'Connections').score,1);
  assert.equal(compareProfile(a,b,[],'Services').score,1);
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
  assert.equal((await request('/api/ta/case?id='+saved.terminal.id+'&epoch=0',undefined,{method:'DELETE',owner:true})).status,200);
  const reopened=await (await request('/api/public-dashboard')).json();
  assert.equal(reopened.submissions.length,0);
});
test('import is private by default when requested, keeps originals, and rejects a bad batch intact',async()=>{
  const request=fixture();
  const row={...sample,caseId:undefined,newTerminal:{name:'Test Case',country:'Spain'}};
  const invalid=await request('/api/ta/import',{epoch:'0',publish:false,rows:[row,{...sample,caseId:'unknown'}]},{owner:true});
  assert.equal(invalid.status,400);
  assert.equal((await (await request('/api/ta/data',undefined,{owner:true})).json()).submissions.length,0);
  assert.equal((await request('/api/ta/import',{epoch:'0',publish:false,rows:[row]},{owner:true})).status,200);
  assert.equal((await request('/api/ta/import',{epoch:'0',publish:false,rows:[row]},{owner:true})).status,400);
  assert.equal((await request('/api/ta/import',{epoch:'0',publish:true,rows:[sample]},{owner:true})).status,200);
  const publicView=await (await request('/api/public-dashboard')).json();
  assert.equal(publicView.submissions.length,1);
  assert.equal(publicView.terminals.length,0);
  assert.equal(publicView.submissions[0].caseId,'metroport');
  assert.deepEqual((await (await request('/api/status')).json()).submitted,['metroport']);
});
test('TA reset is confirmed, clears user-created cases and invalidates drafts',async()=>{
  const request=fixture();
  assert.equal((await request('/api/submission',sample)).status,200);
  assert.equal((await request('/api/ta/themes',{themes:[{field:'Services',theme:'Customs clearance',caseIds:['metroport']}]},{owner:true})).status,200);
  assert.equal((await request('/api/submission',{...sample,caseId:undefined,newTerminal:{name:'Reset Case',country:'Italy'}})).status,200);
  assert.equal((await request('/api/ta/reset',{epoch:'0',confirmation:'RESET'})).status,403);
  assert.equal((await request('/api/ta/reset',{epoch:'0',confirmation:''},{owner:true})).status,400);
  const response=await request('/api/ta/reset',{epoch:'0',confirmation:'RESET'},{owner:true});
  assert.equal(response.status,200);
  const {epoch}=await response.json();
  assert.notEqual(epoch,'0');
  const dashboard=await (await request('/api/public-dashboard')).json();
  assert.deepEqual(dashboard,{submissions:[],accepting:true,epoch,terminals:[],themes:[]});
  assert.equal((await request('/api/submission',sample)).status,409);
  assert.equal((await request('/api/submission',{...sample,epoch})).status,200);
  assert.equal((await request('/api/ta/reset',{epoch:'0',confirmation:'RESET'},{owner:true})).status,409);
  assert.equal((await (await request('/api/public-dashboard')).json()).submissions.length,1);
});
test('same-variable ranking exposes the matching variables and skips incomparable ones',()=>{
  const same={...sample,caseId:'virginia',gateways:[{...sample.gateways[0],name:'Port of Tauranga',km:231}],year:2024,teu:10000};
  const different={...same,caseId:'greer',direction:'Inside-out',gateways:[{...same.gateways[0],name:'Charleston',basis:'Straight line'}]};
  const result=countMatches(sample,same,[]);
  assert.equal(result.compared,6);
  assert.deepEqual(result.same,['Main seaport','Gateway mode','Number of seaports','Development direction','Gateway distance','Reported services']);
  assert.equal(matches(sample,[sample,different,same],[],'Same variables')[0].caseId,'virginia');
});

import {parseWorksheet} from '../web/import.js';
import {cases} from '../web/data.js';
test('Excel import maps known and new terminals and gives a row error for missing fields',()=>{
  const headings=['Case ID','Terminal','Country','Seaport','Distance (km)','Gateway mode','Annual throughput (TEU)','Year'];
  const parsed=parseWorksheet([headings,['metroport','','','Tauranga',231,'Rail','2,500',2024],['','A new port','Spain','Barcelona',400,'Road',null,null]],cases);
  assert.equal(parsed[0].data.caseId,'metroport');
  assert.equal(parsed[0].data.teu,2500);
  assert.equal(parsed[1].data.newTerminal.name,'A new port');
  assert.throws(()=>parseWorksheet([headings,['','A new port','','Barcelona']],cases),/Excel row 2/);
});
