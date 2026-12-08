import {bases,directions,normalizeDirection,judgments,modes,distanceClasses} from './data.js';
import {assetURL} from './ui.js';

const columns=['case_id','terminal','country','latitude','longitude','seaport','seaport_country','seaport_latitude','seaport_longitude','gateway_mode','distance_km','distance_basis','via','development_direction','distance_class','annual_teu','services','advantages','disadvantages','dry_port_assessment','reason'];
const aliases={
  case_id:['case id','terminal id'],terminal:['terminal name','case name','dry port','dry port name'],
  seaport:['seaport name','main gateway','gateway','seaport(s) connected to the dry port'],gateway_mode:['mode','mode(s)','transport mode'],
  distance_km:['distance (km)','distance','distance km'],annual_teu:['annual throughput (TEU)','throughput','teu'],
  distance_class:['qualitative appreciation of distance','distance category'],services:['services provided'],
  dry_port_assessment:['is it a dry port','assessment','is it a dry port?'],reason:['why','assessment reason'],
};
const normalize=value=>String(value??'').trim().normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{Letter}\p{Number}]/gu,'');
const string=value=>String(value??'').trim();
const header=new Map(columns.flatMap(key=>[key,...(aliases[key]||[])].map(label=>[normalize(label),key])));
let workbookLibrary;
function sheetJS() {
  workbookLibrary??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=assetURL('xlsx.full.min.js');
    script.onload=()=>globalThis.XLSX ? resolve(globalThis.XLSX) : reject(new Error('The Excel reader could not start.'));
    script.onerror=()=>reject(new Error('The Excel reader could not load.'));
    document.head.append(script);
  }).catch(error=>{workbookLibrary=undefined;throw error;});
  return workbookLibrary;
}
function number(value,label) {
  if (value==null||string(value)==='') return null;
  if (typeof value==='number') return value;
  const cleaned=string(value).replace(/[\s\u00a0]/g,'').replace(/,(?=\d{3}(?:,|\.|$))/g,'');
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(cleaned)) throw new Error(`${label} must be a number.`);
  return Number(cleaned);
}
function choice(value,options,fallback,label) {
  if (!string(value)) return fallback;
  const matched=options.find(option=>normalize(option)===normalize(value));
  if (!matched) throw new Error(`${label} must use one of ${options.join(', ')}.`);
  return matched;
}
export function parseWorksheet(table,catalog) {
  const top=table.findIndex(row=>row.some(cell=>string(cell)));
  const labels=table[top]?.map(cell=>header.get(normalize(cell)))||[];
  if (!labels.includes('seaport')||!labels.some(key=>['case_id','terminal'].includes(key))) throw new Error('Use a sheet with a Seaport column and a Case ID or Terminal column.');
  if (new Set(labels.filter(Boolean)).size!==labels.filter(Boolean).length) throw new Error('A column is present twice. Use a single column per field.');
  const rows=[];
  for (const [i,cells] of table.entries()) {
    if (i<=top||!cells.some(cell=>string(cell))) continue;
    if (rows.length>=150) throw new Error('Import up to 150 terminal responses per workbook.');
    const row=Object.fromEntries(labels.flatMap((key,index)=>key?[[key,cells[index]]]:[]));
    try {
      const id=string(row.case_id),name=string(row.terminal),country=string(row.country);
      const known=id?catalog.find(port=>port.id.toLowerCase()===id.toLowerCase()):catalog.find(port=>normalize(port.name)===normalize(name)&&(!country||normalize(port.country)===normalize(country)));
      if (id&&!known) throw new Error(`Unknown case ID “${id}”. Leave Case ID blank to create a new terminal.`);
      if (id&&name&&normalize(known.name)!==normalize(name)) throw new Error('Case ID and terminal name refer to different cases.');
      if (!known&&(!name||!country)) throw new Error('Enter both a name and a country for a new terminal.');
      const seaport=string(row.seaport);
      if (!seaport) throw new Error('Enter the seaport.');
      const teu=number(row.annual_teu,'Annual TEU');
      if (teu!==null&&(!Number.isInteger(teu)||teu<0||teu>50000000)) throw new Error('Annual TEU must be a whole number from 0 to 50,000,000.');
      const terminalPin={lat:number(row.latitude,'Latitude'),lon:number(row.longitude,'Longitude')};
      rows.push({
        label:known?.name||name,
        data:{caseId:known?.id,newTerminal:known?undefined:{name,country,...terminalPin},terminalPin,
          gateways:[{name:seaport,country:string(row.seaport_country),lat:number(row.seaport_latitude,'Seaport latitude'),lon:number(row.seaport_longitude,'Seaport longitude'),
            mode:choice(row.gateway_mode,[...modes,'Multimodal'],'Unknown','Mode'),km:number(row.distance_km,'Distance'),basis:choice(row.distance_basis,bases,'Unknown','Distance basis'),via:string(row.via)}],
          direction:normalizeDirection(choice(row.development_direction,[...directions,'Both'],'Unclear','Development direction')),distanceClass:choice(row.distance_class,distanceClasses,'Unknown','Distance class'),teu,
          services:string(row.services),advantages:string(row.advantages),disadvantages:string(row.disadvantages),
          assessment:choice(row.dry_port_assessment,judgments,'Unclear','Dry-port assessment'),why:string(row.reason)||'Reason not reported in workbook.'}
      });
    } catch (error) {throw new Error(`Excel row ${i+1}: ${error.message}`);}
  }
  if (!rows.length) throw new Error('The workbook contains no terminal responses.');
  return rows;
}
export async function readWorkbook(file,catalog) {
  if (!file || !/\.xlsx$/i.test(file.name)) throw new Error('Choose an Excel .xlsx workbook.');
  if (file.size>8_000_000) throw new Error('Choose a workbook under 8 MB.');
  const XLSX=await sheetJS();
  const workbook=XLSX.read(await file.arrayBuffer());
  const sheet=workbook.Sheets.Responses||workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('The workbook contains no sheets.');
  const table=XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',blankrows:true});
  return parseWorksheet(table,catalog);
}
export async function downloadTemplate() {
  const XLSX=await sheetJS();
  const workbook=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([columns]),'Responses');
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([
    ['One row per terminal. Use either a case_id from the atlas or enter the terminal name and country.'],
    ['The seaport column is required. Each workbook row describes one gateway.'],
    ['Enter annual_teu as a whole number, or leave it blank. Distance_class accepts Close, Mid-range, Distant or Unknown.'],
    ['Blank assessments are recorded as Unclear. Blank mode and distance basis are recorded as Unknown.'],
    ['Preview the workbook in TA controls before publishing to both dashboards.']
  ]),'Instructions');
  XLSX.writeFile(workbook,'dry-port-atlas-template.xlsx');
}
