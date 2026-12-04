import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorker} from '../worker/worker.mjs';
import {localDB} from './local-db.mjs';
import {compareProfile} from '../web/similarity.js';

const sample={caseId:'metroport',direction:'Outside-in',gateways:[{name:'Tauranga',km:220,mode:'Rail',basis:'Rail route'}],mainGateway:0,assessment:'Yes',why:'Customs clearance inland',role:'Serves an inland market',services:'Customs clearance',teu:null,year:null,editToken:'a'.repeat(64)};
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
  assert.deepEqual(await (await request('/api/status')).json(),{accepting:true,submitted:['metroport']});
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
