import {gatewayInfo} from './data.js';

export const mainPort=item=>item?.gateways?.[item.mainGateway];
const known=value=>value!==null && value!==undefined && value!=='' && value!=='Unknown' && value!=='Unclear';
const ratio=(a,b)=>a===b?1:a===0||b===0?0:Math.min(a,b)/Math.max(a,b);
const points=value=>new Set((value||'').split(/[\n;,]+/).map(x=>x.trim().toLowerCase()).filter(Boolean));
const serviceSet=(item,categories)=>categories.length?new Set(categories.filter(theme=>theme.caseIds.includes(item.caseId)).map(theme=>theme.theme)):points(item.services);
function average(values) {return values.length?values.reduce((sum,n)=>sum+n,0)/values.length:null;}
export function compareProfile(a,b,themes,lens='Combined') {
  const pa=mainPort(a), pb=mainPort(b), scores=[], explanation=[];
  if (lens!=='Services') {
    const connections=[];
    if (known(pa?.mode) && known(pb?.mode)) {
      connections.push(Number(pa.mode===pb.mode));
      explanation.push(pa.mode===pb.mode?`Same mode (${pa.mode.toLowerCase()})`:`Different modes (${pa.mode.toLowerCase()} / ${pb.mode.toLowerCase()})`);
    }
    if (known(pa?.basis) && pa.basis===pb?.basis && known(pa.km) && known(pb.km)) {
      connections.push(ratio(pa.km,pb.km));
      explanation.push(`${pa.km.toLocaleString()} vs ${pb.km.toLocaleString()} km (${pa.basis.toLowerCase()})`);
    }
    if (a.gateways.length && b.gateways.length) connections.push(Number((a.gateways.length===1)===(b.gateways.length===1)));
    if (lens==='Combined' && known(a.direction) && known(b.direction)) {
      connections.push(Number(a.direction===b.direction));
      if (a.direction===b.direction) explanation.push(`Same development direction (${a.direction.toLowerCase()})`);
    }
    const score=average(connections);
    if (score!==null) scores.push(score);
  }
  if (lens!=='Connections') {
    const categories=themes.filter(theme=>theme.field==='Services');
    const sa=serviceSet(a,categories),sb=serviceSet(b,categories);
    if (sa.size && sb.size) {
      const common=[...sa].filter(item=>sb.has(item));
      scores.push(common.length/new Set([...sa,...sb]).size);
      explanation.push(common.length?`Shared services: ${common.slice(0,3).join(', ')}`:'Different reported services');
    }
  }
  return {score:average(scores),explanation};
}
const gatewayName=port=>port?.name?(gatewayInfo(port.name)?.name||port.name).trim().toLowerCase():null;
const gatewayNames=item=>new Set(item.gateways.map(gatewayName).filter(Boolean));
const equalSets=(left,right)=>left.size===right.size&&[...left].every(value=>right.has(value));
const near=(left,right)=>ratio(left,right)>=.9;
export const comparisonVariables=[
  ['seaports','Seaports'],
  ['mode','Gateway mode'],
  ['distance','Gateway distance'],
  ['direction','Development direction'],
  ['throughput','Annual throughput'],
  ['services','Services'],
  ['advantages','Advantages'],
  ['disadvantages','Disadvantages'],
  ['assessment','Dry-port assessment']
];
const mapVariables=[
  ['main-seaport','Main seaport'],
  ['mode','Gateway mode'],
  ['gateway-count','Number of seaports'],
  ['direction','Development direction'],
  ['distance','Gateway distance'],
  ['throughput','Annual throughput'],
  ['services','Reported services']
];

export function countMatches(a,b,themes,selected) {
  const pa=mainPort(a),pb=mainPort(b);
  const tests={
    'main-seaport':()=>[gatewayName(pa),gatewayName(pb)],
    'gateway-count':()=>[a.gateways.length,b.gateways.length],
    seaports:()=>[gatewayNames(a),gatewayNames(b),equalSets],
    mode:()=>[pa?.mode,pb?.mode],
    direction:()=>[a.direction,b.direction],
    distance:()=>known(pa?.basis)&&pa.basis===pb?.basis?[pa.km,pb.km,near]:[],
    throughput:()=>known(a.year)&&a.year===b.year?[a.teu,b.teu,near]:[],
    assessment:()=>[a.assessment||null,b.assessment||null,(left,right)=>left===right]
  };
  function qualitative(field,label) {
    const categories=themes.filter(theme=>theme.field===label);
    const coded=item=>new Set(categories.filter(theme=>theme.caseIds.includes(item.caseId)).map(theme=>theme.theme));
    const left=coded(a),right=coded(b);
    if ((left.size&&right.size)||(!selected&&categories.length)) return [left,right,equalSets];
    return [points(a[field]),points(b[field]),equalSets];
  }
  tests.services=()=>qualitative('services','Services');
  tests.advantages=()=>qualitative('advantages','Advantages');
  tests.disadvantages=()=>qualitative('disadvantages','Disadvantages');
  const comparable=value=>value instanceof Set?value.size>0:known(value);
  const comparisons=[];
  const variables=selected?comparisonVariables.filter(([key])=>selected.includes(key)):mapVariables;
  for (const [key,label] of variables) {
    const [left,right,test=(l,r)=>l===r]=tests[key]();
    const available=key==='assessment'?Boolean(left&&right):comparable(left)&&comparable(right);
    if (available) comparisons.push({label,match:test(left,right)});
  }
  const same=comparisons.filter(item=>item.match).map(item=>item.label);
  return {same,compared:comparisons.length,comparisons};
}
export function matches(item,all,themes,lens) {
  if (lens==='Same variables') {
    return all.filter(candidate=>candidate.caseId!==item.caseId)
      .map(candidate=>({caseId:candidate.caseId,...countMatches(item,candidate,themes)}))
      .filter(candidate=>candidate.same.length)
      .sort((a,b)=>b.same.length-a.same.length||b.compared-a.compared||a.caseId.localeCompare(b.caseId)).slice(0,2);
  }
  return all.filter(candidate=>candidate.caseId!==item.caseId)
    .map(candidate=>({caseId:candidate.caseId,...compareProfile(item,candidate,themes,lens)}))
    .filter(candidate=>candidate.score!==null && candidate.score>0)
    .sort((a,b)=>b.score-a.score || a.caseId.localeCompare(b.caseId)).slice(0,2);
}
