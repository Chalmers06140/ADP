import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorker} from '../worker/worker.mjs';
import {localDB} from './local-db.mjs';
import {compareCases,medianThroughput,throughputClass,rankedPairs,similarCases,mostDissimilar} from '../web/similarity.js';

const sample={epoch:'0',caseId:'metroport',direction:'Outside-in',gateways:[{name:'Tauranga',km:220,mode:'Rail',basis:'Rail route'}],mainGateway:0,assessment:'Yes',why:'Customs clearance inland',role:'Serves an inland market',services:'Customs clearance',teu:null,year:null,editToken:'a'.repeat(64)};
const testPassword='test-seminar-password';
const pagesOrigin='https://chalmers06140.github.io';
const worker=createWorker({'index.html':['text/html','Atlas']});
function fixture(DB=localDB()) {
  const env={DB,ATLAS_TA_PASSWORD:testPassword};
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
test('retrying a new submission uses its request token and closed intake blocks writes',async()=>{
  const request=fixture();
  assert.equal((await request('/api/submission',sample)).status,200);
  assert.equal((await request('/api/submission',{...sample,editToken:'b'.repeat(64)})).status,409);
  assert.equal((await request('/api/submission',{...sample,why:'Updated reason'})).status,200);
  assert.equal((await request('/api/ta/settings',{accepting:false},{signedIn:true})).status,200);
  assert.equal((await request('/api/submission',sample)).status,409);
});
test('any student can reopen a public response and save an edit without a token',async()=>{
  const request=fixture();
  const path='/api/submission/edit';
  const key={caseId:sample.caseId,epoch:sample.epoch};
  assert.equal((await request(path,undefined,{method:'OPTIONS'})).status,204);
  assert.equal((await request('/api/submission',sample)).status,200);
  const opened=await request(path,key);
  assert.equal(opened.status,200);
  assert.equal(opened.headers.get('Cache-Control'),'no-store');
  const {submission,revision}=await opened.json();
  assert.equal(submission.why,sample.why);
  assert.equal(submission.editToken,undefined);
  const updated={...submission,...key,revision,why:'Updated from another browser'};
  assert.equal((await request('/api/submission',updated)).status,200);
  assert.equal((await request('/api/submission',updated)).status,409);
  const publicView=await (await request('/api/public-dashboard')).json();
  const taView=await (await request('/api/ta/data',undefined,{signedIn:true})).json();
  assert.deepEqual(publicView,taView);
  assert.equal(publicView.submissions.length,1);
  assert.equal(publicView.submissions[0].why,updated.why);
  const latest=await (await request(path,key)).json();
  assert.equal((await request('/api/ta/settings',{accepting:false},{signedIn:true})).status,200);
  assert.equal((await request(path,key)).status,409);
  assert.equal((await request('/api/submission',{...updated,revision:latest.revision})).status,409);
  assert.equal((await request('/api/ta/settings',{accepting:true},{signedIn:true})).status,200);
  assert.equal((await request('/api/ta/case?id=metroport&epoch=0',undefined,{signedIn:true,method:'DELETE'})).status,200);
  assert.equal((await request(path,key)).status,404);
  assert.equal((await request('/api/submission',{...updated,revision:latest.revision})).status,409);
  assert.equal((await (await request('/api/public-dashboard')).json()).submissions.length,0);
});
test('student edits cannot read or change a private response',async()=>{
  const db=localDB();
  const request=fixture(db);
  const revision='2026-12-01T10:00:00.000Z';
  const {editToken,...payload}=sample;
  await db.prepare('INSERT INTO submissions (case_id,edit_token,payload,updated_at,public_visible) VALUES (?,?,?,?,0)')
    .bind(sample.caseId,editToken,JSON.stringify(payload),revision).run();
  assert.equal((await request('/api/submission/edit',{caseId:sample.caseId,epoch:sample.epoch})).status,404);
  assert.equal((await request('/api/submission',{...payload,revision,why:'Attempt to modify a private response'})).status,409);
  assert.equal((await (await request('/api/public-dashboard')).json()).submissions.length,0);
  const taView=await (await request('/api/ta/data',undefined,{signedIn:true})).json();
  assert.equal(taView.submissions[0].why,sample.why);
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
test('workbook import publishes to both dashboards and rejects bad batches intact',async()=>{
  const request=fixture();
  const row={...sample,caseId:undefined,newTerminal:{name:'Test Case',country:'Spain'},direction:'Both'};
  const invalid=await request('/api/ta/import',{epoch:'0',publish:true,rows:[row,{...sample,caseId:'unknown'}]},{signedIn:true});
  assert.equal(invalid.status,400);
  assert.equal((await (await request('/api/ta/data',undefined,{signedIn:true})).json()).submissions.length,0);
  assert.equal((await request('/api/ta/import',{epoch:'0',publish:false,rows:[row]},{signedIn:true})).status,400);
  assert.equal((await request('/api/ta/import',{epoch:'0',publish:true,rows:[row]},{signedIn:true})).status,200);
  assert.equal((await request('/api/ta/import',{epoch:'0',publish:true,rows:[row]},{signedIn:true})).status,400);
  assert.equal((await request('/api/submission',{...sample,direction:'Bi-directional'})).status,200);
  const publicView=await (await request('/api/public-dashboard')).json();
  const taView=await (await request('/api/ta/data',undefined,{signedIn:true})).json();
  assert.deepEqual(publicView,taView);
  assert.equal(publicView.submissions.length,2);
  assert.equal(publicView.terminals.length,1);
  assert.ok(publicView.submissions.every(row=>row.direction==='Bi-directional'));
  assert.deepEqual((await (await request('/api/status')).json()).submitted,[publicView.terminals[0].id,'metroport']);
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

test('four comparison variables use median TEU class, reported distance, direction and assessment',()=>{
  const a={...sample,teu:10000,distanceClass:'Close'};
  const b={...sample,caseId:'virginia',direction:'Inside-out',assessment:'No',teu:10000,distanceClass:'Distant',gateways:[{...sample.gateways[0],km:220,mode:'Road',name:'Another port'}]};
  const c={...sample,caseId:'greer',direction:'Inside-out',assessment:'No',teu:21000,distanceClass:'Distant'};
  const d={...sample,caseId:'zaragoza',assessment:'Yes',teu:10000,distanceClass:'Close',gateways:[{...sample.gateways[0],km:2,mode:'Rail + road'}],advantages:'Other theme',disadvantages:'Other drawback'};
  const rows=[a,b,c,d];
  const median=medianThroughput(rows);
  assert.equal(median,10000);
  assert.equal(medianThroughput([a,c]),15500);
  assert.equal(medianThroughput([sample]),null);
  assert.equal(throughputClass(b.teu,median),'At or below median');
  assert.equal(throughputClass(c.teu,median),'Above median');
  assert.deepEqual(compareCases(a,d,median).same,[
    {label:'Annual TEU class',left:'At or below median',right:'At or below median'},
    {label:'Qualitative distance',left:'Close',right:'Close'},
    {label:'Development direction',left:'Outside-in',right:'Outside-in'},
    {label:'Is it a dry-port?',left:'Yes',right:'Yes'}
  ]);
  assert.deepEqual(compareCases(a,c,median).same,[]);
  assert.equal(rankedPairs(rows,median).length,6);
  assert.deepEqual(rankedPairs(rows,median)[0],{left:a.caseId,right:d.caseId,...compareCases(a,d,median)});
  assert.equal(similarCases(a,rows,median)[0].caseId,d.caseId);
  const incomplete={...sample,direction:'Unclear',assessment:'Unclear'};
  assert.equal(compareCases(a,incomplete,median).compared,0);
  assert.equal(rankedPairs([a,incomplete],median).length,0);
  assert.deepEqual(compareCases(a,{...d,direction:'Bi-directional'},median).different,[{label:'Development direction',left:'Outside-in',right:'Bi-directional'}]);
});

test('pair rankings count matches out of four and exclude missing values from reported differences',()=>{
  const left={...sample,teu:10000,distanceClass:'Close'};
  const incomplete={...left,caseId:'virginia',teu:null};
  const complete={...left,caseId:'zaragoza',teu:9000};
  const comparison=compareCases(left,incomplete,10000);
  assert.equal(comparison.same.length,3);
  assert.equal(comparison.total,4);
  assert.equal(comparison.score,0.75);
  assert.deepEqual(comparison.unavailable,['Annual TEU class']);
  assert.deepEqual(comparison.different,[]);
  assert.equal(similarCases(left,[left,incomplete,complete],10000)[0].caseId,'zaragoza');
  const someDifferences={...incomplete,distanceClass:'Distant',direction:'Inside-out'};
  const allDifferences={...someDifferences,teu:20000,assessment:'No'};
  assert.ok(mostDissimilar(compareCases(left,allDifferences,10000),compareCases(left,someDifferences,10000))<0);
});

test('mode access uses only identified modes from every connection',()=>{
  const entry={gateways:[{mode:'Unknown'},{mode:'Road + inland waterway'},{mode:'Rail'},{mode:'Multimodal'}]};
  assert.deepEqual(reportedModes(entry),['Rail','Road','Inland waterway']);
  assert.deepEqual(reportedModes({gateways:[{mode:'Multimodal'}]}),[]);
});

import {parseWorksheet} from '../web/import.js';
import {cases,reportedModes} from '../web/data.js';
test('Excel import maps known and new terminals and gives a row error for missing fields',()=>{
  const headings=['Case ID','Terminal','Country','Seaport','Distance (km)','Gateway mode','Annual throughput (TEU)','Year','Qualitative appreciation of distance','Development direction'];
  const parsed=parseWorksheet([headings,['metroport','','','Tauranga',231,'Rail','2,500',2024,'Close','both'],['','A new port','Spain','Barcelona',400,'Road',null,null]],cases);
  assert.equal(parsed[0].data.caseId,'metroport');
  assert.equal(parsed[0].data.teu,2500);
  assert.equal(parsed[0].data.distanceClass,'Close');
  assert.equal(parsed[0].data.direction,'Bi-directional');
  assert.equal(parsed[0].data.year,undefined);
  assert.equal(parsed[1].data.newTerminal.name,'A new port');
  assert.throws(()=>parseWorksheet([headings,['','A new port','','Barcelona']],cases),/Excel row 2/);
  assert.throws(()=>parseWorksheet([headings,['metroport','','','Tauranga',231,'Rail','2.5']],cases),/Annual TEU must be a whole number/);
});

import {readFileSync} from 'node:fs';
import {projectEqualEarth,unprojectEqualEarth,splitConnection,worldShapes} from '../web/equal-earth.js';
test('Equal Earth matches the published example and inverts case and polar coordinates',()=>{
  const example=projectEqualEarth(47,122);
  assert.equal(example.x.toFixed(2),'1.55');
  assert.equal(example.y.toFixed(2),'0.89');
  for(const [lat,lon] of [[0,0],[90,30],[-90,-150],[-36.91,174.82],[70,179],[-25,-180]]) {
    const {x,y}=projectEqualEarth(lat,lon);
    const point=unprojectEqualEarth(x,y);
    assert.ok(Math.abs(point.lat-lat)<1e-5);
    assert.ok(Math.abs(point.lng-lon)<1e-8);
  }
  assert.ok(projectEqualEarth(70,180).x<projectEqualEarth(0,180).x);
});
test('coastlines and connections split at the antimeridian on the projected world',()=>{
  const topo=JSON.parse(readFileSync(new URL('../web/world.json',import.meta.url)));
  const points=worldShapes(topo).flat(2);
  assert.ok(points.length>1000);
  assert.ok(points.every(([,lon])=>Math.abs(lon)<=180));
  assert.ok(points.some(([lat,lon])=>lat===-90&&lon===180));
  assert.deepEqual(splitConnection([-16,170],[-20,-170]),[[[-16,170],[-18,180]],[[-18,-180],[-20,-170]]]);
  assert.deepEqual(splitConnection([38,-78],[36,-76]),[[[38,-78],[36,-76]]]);
});
test('the example migration updates only private, identified examples with missing classes',()=>{
  const db=localDB();
  const scenarios=[
    ['added-1251fdd32779c9bd1cbe8fc7','TEST — Delta East',0,undefined,'Close'],
    ['added-64103bb5f7dfeda8fddaf98f','TEST — Rhine Gateway',0,'Unknown','Mid-range'],
    ['added-54627214be92f86bd513ed74','TEST — Blue Ridge B',1,undefined,undefined],
    ['added-9af66f173e4f9f06f9d0373b','A different case',0,undefined,undefined],
    ['added-d7e28c572766a42972b89a91','TEST — Blue Ridge A',0,'Close','Close']
  ];
  for (const [id,name,visible,distanceClass] of scenarios) {
    db.prepare('INSERT INTO custom_terminals (case_id,name,country) VALUES (?,?,?)').bind(id,name,'Test').run();
    db.prepare('INSERT INTO submissions (case_id,edit_token,payload,updated_at,public_visible) VALUES (?,?,?,?,?)')
      .bind(id,'unused',JSON.stringify({distanceClass,teu:100000}),'before',visible).run();
  }
  const migration=readFileSync(new URL('../drizzle/0003_demo_distance_classes.sql',import.meta.url),'utf8');
  db.prepare(migration).run();
  db.prepare(migration).run();
  for (const [id,,visible,,expected] of scenarios) {
    const row=db.prepare('SELECT payload,updated_at,public_visible FROM submissions WHERE case_id=?').bind(id).first();
    assert.deepEqual(JSON.parse(row.payload),{...(expected?{distanceClass:expected}:{}),teu:100000});
    assert.equal(row.updated_at,'before');
    assert.equal(row.public_visible,visible);
  }
});


test('publishing the seminar examples leaves other private rows untouched',()=>{
  const db=localDB();
  const cases=[
    ['added-1251fdd32779c9bd1cbe8fc7','TEST — Delta East',1],
    ['added-64103bb5f7dfeda8fddaf98f','Different case name',0],
    ['added-ffffffffffffffffffffffff','TEST — Other private import',0]
  ];
  for (const [id,name] of cases) {
    db.prepare('INSERT INTO custom_terminals (case_id,name,country) VALUES (?,?,?)').bind(id,name,'Test').run();
    db.prepare('INSERT INTO submissions (case_id,edit_token,payload,updated_at,public_visible) VALUES (?,?,?,?,0)').bind(id,'unused','{}','before').run();
  }
  const migration=readFileSync(new URL('../drizzle/0004_publish_seminar_examples.sql',import.meta.url),'utf8');
  db.prepare(migration).run();
  db.prepare(migration).run();
  for (const [id,,visible] of cases) {
    const row=db.prepare('SELECT payload,updated_at,public_visible FROM submissions WHERE case_id=?').bind(id).first();
    assert.deepEqual({...row},{payload:'{}',updated_at:'before',public_visible:visible});
  }
});
