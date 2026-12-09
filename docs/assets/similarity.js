import {directions,distanceClasses,judgments} from './data.js';

export function medianThroughput(rows) {
  const values=rows.map(row=>row.teu).filter(Number.isInteger).sort((a,b)=>a-b);
  if (!values.length) return null;
  const mid=Math.floor(values.length/2);
  return values.length%2?values[mid]:(values[mid-1]+values[mid])/2;
}

export function throughputClass(value,median) {
  if (!Number.isInteger(value)||median===null) return null;
  return value<=median?'At or below median':'Above median';
}

const reported=value=>value!=='Unclear'&&value!=='Unknown';
const known=(value,options)=>options.includes(value)&&reported(value)?value:null;

export function compareCases(left,right,median) {
  const vars=[
    ['Annual TEU class',throughputClass(left.teu,median),throughputClass(right.teu,median)],
    ['Qualitative distance',known(left.distanceClass,distanceClasses),known(right.distanceClass,distanceClasses)],
    ['Development direction',known(left.direction,directions),known(right.direction,directions)],
    ['Is it a dry-port?',known(left.assessment,judgments),known(right.assessment,judgments)]
  ];
  const compared=vars.filter(([,a,b])=>a!==null&&b!==null)
    .map(([label,left,right])=>({label,left,right}));
  const same=compared.filter(item=>item.left===item.right);
  const different=compared.filter(item=>item.left!==item.right);
  const unavailable=vars.filter(([,a,b])=>a===null||b===null).map(([label])=>label);
  return {same,different,unavailable,total:vars.length,compared:compared.length,score:compared.length?same.length/vars.length:null};
}

const eligible=pair=>pair.compared>=2;
export const mostSimilar=(a,b)=>b.score-a.score||b.compared-a.compared;
export const mostDissimilar=(a,b)=>b.different.length-a.different.length||b.compared-a.compared;

export function rankedPairs(rows,median) {
  return rows.flatMap((left,i)=>rows.slice(i+1).map(right=>({
    left:left.caseId,right:right.caseId,...compareCases(left,right,median)
  }))).filter(eligible).sort(mostSimilar);
}

export function similarCases(row,rows,median) {
  return rows.filter(other=>other.caseId!==row.caseId)
    .map(other=>({caseId:other.caseId,...compareCases(row,other,median)}))
    .filter(pair=>eligible(pair)&&pair.same.length)
    .sort(mostSimilar).slice(0,2);
}
