import {distanceClasses,judgments} from './data.js';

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

const reportedDistance=row=>distanceClasses.slice(0,3).includes(row.distanceClass)?row.distanceClass:null;

export function compareCases(left,right,median) {
  const vars=[
    ['Qualitative distance',reportedDistance(left),reportedDistance(right)],
    ['Annual TEU class',throughputClass(left.teu,median),throughputClass(right.teu,median)],
    ['Is it a dry-port?',judgments.includes(left.assessment)?left.assessment:null,judgments.includes(right.assessment)?right.assessment:null]
  ];
  const compared=vars.filter(([,a,b])=>a!==null&&b!==null);
  const same=compared.filter(([,a,b])=>a===b).map(([label])=>label);
  const different=compared.filter(([,a,b])=>a!==b).map(([label])=>label);
  return {same,different,compared:compared.length,score:compared.length?same.length/compared.length:null};
}

const eligible=pair=>pair.compared>=2;
export const mostSimilar=(a,b)=>b.score-a.score||b.compared-a.compared;
export const mostDissimilar=(a,b)=>a.score-b.score||b.compared-a.compared;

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
