export const mainPort=item=>item?.gateways?.[item.mainGateway];
const known=value=>value!==null && value!==undefined && value!=='' && value!=='Unknown' && value!=='Unclear';
const ratio=(a,b)=>a===b?1:a===0||b===0?0:Math.min(a,b)/Math.max(a,b);
const points=value=>new Set(value.split(/[\n;]+/).map(x=>x.trim().toLowerCase()).filter(Boolean));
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
    const set=item=>categories.length?new Set(categories.filter(theme=>theme.caseIds.includes(item.caseId)).map(theme=>theme.theme)):points(item.services);
    const sa=set(a), sb=set(b);
    if (sa.size && sb.size) {
      const common=[...sa].filter(item=>sb.has(item));
      scores.push(common.length/new Set([...sa,...sb]).size);
      explanation.push(common.length?`Shared services: ${common.slice(0,3).join(', ')}`:'Different reported services');
    }
  }
  return {score:average(scores),explanation};
}
export function matches(item,all,themes,lens) {
  return all.filter(candidate=>candidate.caseId!==item.caseId)
    .map(candidate=>({caseId:candidate.caseId,...compareProfile(item,candidate,themes,lens)}))
    .filter(candidate=>candidate.score!==null && candidate.score>0)
    .sort((a,b)=>b.score-a.score || a.caseId.localeCompare(b.caseId)).slice(0,2);
}
