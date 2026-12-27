import { DatabaseSync } from 'node:sqlite'
import { mkdirSync,readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root=join(homedir(),'Library','Application Support','RaveAtlas')
mkdirSync(root,{recursive:true,mode:0o700})
const db=new DatabaseSync(join(root,'prices.sqlite'))
db.exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL;')
if(!db.prepare('PRAGMA user_version').get().user_version){
 db.exec('BEGIN;'+readFileSync(new URL('./schema.sql',import.meta.url),'utf8')+';PRAGMA user_version=1; COMMIT;')
}
if(db.prepare('PRAGMA user_version').get().user_version<2){
 db.exec('BEGIN;'+readFileSync(new URL('./market.sql',import.meta.url),'utf8')+';PRAGMA user_version=2; COMMIT;')
}
if(db.prepare('PRAGMA user_version').get().user_version<3){
 db.exec('BEGIN;'+readFileSync(new URL('./radar.sql',import.meta.url),'utf8')+';DELETE FROM scans;DELETE FROM market;PRAGMA user_version=3; COMMIT;')
}
class Query{
 constructor(text){this.sql=db.prepare(text);this.values=[]}
 bind(...args){this.values=args;return this}
 first(){return this.sql.get(...this.values)||null}
 all(){return {results:this.sql.all(...this.values)}}
 run(){return {meta:this.sql.run(...this.values)}}
}
export const env={RAVE_FEED_KEY:process.env.RAVE_FEED_KEY,RAVE_FEED_URL:process.env.RAVE_FEED_URL,DB:{
 prepare(text){return new Query(text)},
 batch(list){
  try{db.exec('BEGIN IMMEDIATE');const result=list.map(s=>s.all());db.exec('COMMIT');return result}
  catch(e){db.exec('ROLLBACK');throw e}
 }
}}
