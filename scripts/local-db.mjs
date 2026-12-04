import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function localDB() {
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0000_atlas.sql',import.meta.url),'utf8'));
  const prepare=(sql,values=[])=>({bind(...args){return prepare(sql,args);},first(){return sqlite.prepare(sql).get(...values)||null;},all(){return {results:sqlite.prepare(sql).all(...values)};},run(){return {meta:sqlite.prepare(sql).run(...values)};}});
  return {prepare};
}
