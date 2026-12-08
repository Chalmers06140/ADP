import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function localDB() {
  const sqlite=new DatabaseSync(':memory:');
  for (const migration of ['0000_atlas','0001_public_atlas','0002_ta_login','0003_demo_distance_classes','0004_publish_seminar_examples']) sqlite.exec(readFileSync(new URL(`../drizzle/${migration}.sql`,import.meta.url),'utf8'));
  const prepare=(sql,values=[])=>({bind(...args){return prepare(sql,args);},first(){return sqlite.prepare(sql).get(...values)||null;},all(){return {results:sqlite.prepare(sql).all(...values)};},run(){return {meta:sqlite.prepare(sql).run(...values)};},execute(){return /^\s*SELECT/i.test(sql)?this.all():this.run();}});
  function batch(statements) {
    sqlite.exec('BEGIN');
    try {const results=statements.map(statement=>statement.execute());sqlite.exec('COMMIT');return results;}
    catch (error) {sqlite.exec('ROLLBACK');throw error;}
  }
  return {prepare,batch};
}
