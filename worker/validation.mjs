import {cases, modes, bases, directions, judgments, fields, gatewayInfo} from '../web/data.js';

const caseIds=new Set(cases.map(item=>item.id));
export const validCase=id=>caseIds.has(id);
export const fail=(message,status=400)=>Object.assign(new Error(message), {status});
function text(value,max,label,required=false) {
  if (typeof value !== 'string') value='';
  value=value.trim();
  if (required && !value) throw fail(`${label} is required.`);
  if (value.length>max) throw fail(`${label} is limited to ${max} characters.`);
  return value;
}
function choice(value, options, label) {
  if (!options.includes(value)) throw fail(`Choose a valid ${label}.`);
  return value;
}
function number(value,min,max,label,integer=false) {
  if (value===null || value===undefined || value==='') return null;
  if (typeof value!=='number' || !Number.isFinite(value) || value<min || value>max || (integer && !Number.isInteger(value))) throw fail(`${label} is outside the allowed range.`);
  return value;
}
function pin(lat,lon) {
  const a=number(lat,-90,90,'Latitude'), b=number(lon,-180,180,'Longitude');
  if ((a===null)!==(b===null)) throw fail('Enter both coordinates for a map pin.');
  return {lat:a,lon:b};
}
export function submission(data, isKnown=validCase) {
  if (!data || !isKnown(data.caseId)) throw fail('Choose a listed terminal or add a new one.');
  if (!Array.isArray(data.gateways) || data.gateways.length<1 || data.gateways.length>8) throw fail('Enter between one and eight seaports.');
  const mainGateway=number(data.mainGateway,0,data.gateways.length-1,'Main gateway',true);
  if (mainGateway===null) throw fail('Select a main gateway.');
  const gateways=data.gateways.map((row,index)=>{
    const name=text(row?.name,120,`Seaport ${index+1}`,true);
    const known=gatewayInfo(name);
    const {lat,lon}=pin(row.lat,row.lon);
    return {name,country:text(row.country,80,'Gateway country')||known?.country||'', lat:lat??known?.lat??null,lon:lon??known?.lon??null,
      mode:choice(row.mode,modes,'gateway mode'),basis:choice(row.basis,bases,'distance basis'),km:number(row.km,0,30000,'Distance'),
      via:text(row.via,120,'Via')};
  });
  const teu=number(data.teu,0,50000000,'Throughput',true);
  const year=number(data.year,1900,new Date().getUTCFullYear()+1,'Reporting year',true);
  if ((teu===null)!==(year===null)) throw fail('Provide both annual TEU and its reporting year, or leave both blank.');
  return {caseId:data.caseId,gateways,mainGateway,
    direction:choice(data.direction,directions,'development direction'),teu,year,
    services:text(data.services,1200,'Services'),advantages:text(data.advantages,1200,'Advantages'),disadvantages:text(data.disadvantages,1200,'Disadvantages'),
    role:text(data.role,260,'Terminal role',true),assessment:choice(data.assessment,judgments,'dry-port assessment'),why:text(data.why,360,'Reason',true),
    terminalPin:pin(data.terminalPin?.lat,data.terminalPin?.lon)};
}
export function terminalDetails(value) {
  const name=text(value?.name,120,'Terminal name',true).replace(/\s+/g,' ');
  const country=text(value?.country,80,'Terminal country',true).replace(/\s+/g,' ');
  return {name,country,...pin(value?.lat,value?.lon)};
}
export function terminalKey({name,country}) {
  return [name,country].map(value=>value.normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{Letter}\p{Number}]/gu,'')).join('|');
}
export function groupings(value,submitted) {
  if (!Array.isArray(value) || value.length>100) throw fail('Provide a list of up to 100 themes.');
  const accepted=new Set(submitted), names=new Set();
  return value.map(row=>{
    const field=choice(row?.field,fields,'theme field');
    const theme=text(row.theme,90,'Theme',true);
    const name=`${field}:${theme.toLowerCase()}`;
    if (names.has(name)) throw fail(`Duplicate theme: ${theme}.`);
    names.add(name);
    if (!Array.isArray(row.caseIds) || !row.caseIds.length || row.caseIds.some(id=>!accepted.has(id))) throw fail(`Use submitted case IDs for ${theme}.`);
    return {field,theme,caseIds:[...new Set(row.caseIds)]};
  });
}
