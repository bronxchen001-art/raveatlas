import {env} from "cloudflare:workers"
import {combined} from "./providers"
import {stageIds,featuredIds,events,findEvent} from "./events"
import {parseQuery,match,today,hit,defaultQuery,uniqueChannels,variation} from "./radar"
import type {Profile,Query,Quote,Sample,Watch,Market} from "./radar"

// This shared dataset is scoped to an owner-private Site. Never expose it via a public Site.
function database(){
 if(!env.DB)throw Error('尚未连接数据库')
 return env.DB
}
type Row={id:string,key:string,params:string,hotelId:string,name:string,target:number,created:number}
type Scan={key:string,params:string,checked:number,json:string|null,error:string|null}
export async function state():Promise<Profile>{
 const db=database()
 const feature=stageIds.map(findEvent).find(f=>f.start>today())
 const q=feature?defaultQuery(feature):undefined
 const [likes,rows,points,featured,charts]=await db.batch([
  db.prepare('SELECT event FROM bookmarks'),
  db.prepare('SELECT w.*, s.json,s.checked,s.error FROM watches w LEFT JOIN scans s ON s.key=w.key ORDER BY w.created DESC'),
  db.prepare('SELECT * FROM (SELECT *,ROW_NUMBER() OVER (PARTITION BY watchId ORDER BY at DESC) AS n FROM samples) WHERE n<=90 ORDER BY at'),
  db.prepare('SELECT * FROM scans WHERE key=?').bind(q?JSON.stringify(q):''),
  db.prepare(`SELECT m.*,s.error,s.checked FROM (SELECT *,row_number() OVER (PARTITION BY key ORDER BY at DESC) as seq FROM market WHERE at >= ?) m JOIN scans s ON s.key=m.key WHERE m.seq<=40 AND json_array_length(s.json,'$.hotels')>0 ORDER BY m.at DESC`).bind(new Date(Date.now()-7*86400000).toISOString())
 ])
 const watches=(rows.results as unknown as (Row&Scan)[]).map(r=>{
  const quote:Quote|null=r.json?JSON.parse(r.json):null
  const history=(points.results as unknown as (Sample&{watchId:string})[]).filter(p=>p.watchId===r.id).map(({at,total,nightly,hotel})=>({at,total,nightly,hotel}))
  const found=match(quote,r.hotelId)
  return {id:r.id,q:JSON.parse(r.params),hotelId:r.hotelId,name:r.name,target:r.target,created:r.created,current:found,at:found?.at??quote?.at??null,checked:r.checked||0,error:r.error,history,partial:quote?.partial??false} as Watch
 })
 const scan=featured.results[0] as Scan|undefined
 const data:Quote|null=scan?.json?JSON.parse(scan.json):null
 const prices:Record<string,Market>={}
 const collected=charts.results as unknown as {event:string,key:string,at:string,min:number,median:number,count:number,channels:string,partial:number,error:string}[]
 for(const f of events){
  const key=JSON.stringify(defaultQuery(f)), recent=collected.filter(e=>e.key===key), r=recent[0]
  if(!r||r.error||Date.now()-Date.parse(r.at)>12*3600000)continue
  const points=recent.map(x=>x.min)
  prices[f.id]={at:r.at,min:r.min,median:r.median,count:r.count,partial:!!r.partial,channels:JSON.parse(r.channels),previous:points[1],low:Math.min(...points),times:points.length,mean:points.reduce((a,b)=>a+b,0)/points.length}
 }
 return {prices,featured:q?{q,at:match(data,'')?.at??data?.at??null,h:match(data,''),checked:scan?.checked??0,partial:data?.partial??false,error:scan?.error??null}:undefined,likes:likes.results.map(row=>String((row as {event:string}).event)),watches}
}
function sample(id:string,hotelId:string,quote:Quote){
 const h=match(quote,hotelId)
 return h?database().prepare('INSERT OR IGNORE INTO samples (id,watchId,at,nightly,total,hotel) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM watches WHERE id=?)').bind(id+'@'+(h.at||quote.at),id,h.at||quote.at,h.nightly,h.total,h.name,id):null
}
const minutes=60*1000
export async function search(input:Query,force=false){
 const q=parseQuery(input),f=findEvent(q.event),key=JSON.stringify(q),db=database()
 const stamp=Date.now()
 const prior=await db.prepare('SELECT * FROM scans WHERE key=?').bind(key).first<Scan>()
 const previous:Quote|null=prior?.json?JSON.parse(prior.json):null
 const fallback=(message:string)=>({quote:previous,error:message,checked:prior?.checked||0})
 if(prior&&prior.checked>stamp-(force?minutes:15*minutes)&&!prior.error&&previous?.version===2)return {quote:previous,error:null,checked:prior.checked}
 const lock=await db.prepare('INSERT INTO scans (key,params,checked,lockUntil) VALUES (?,?,0,?) ON CONFLICT(key) DO UPDATE SET lockUntil=excluded.lockUntil WHERE scans.lockUntil<?').bind(key,key,stamp+55000,stamp).run()
 if(!lock.meta.changes)return fallback('相同条件正在查询，请稍候刷新')
 try{
  const quote=await combined(q,f)
  const saved=Date.now()
  if(previous?.version===2&&Date.parse(previous.at)>Date.parse(quote.at))throw Error('报价源返回了较早的数据，已保留上次报价')
  const watchers=await db.prepare('SELECT * FROM watches WHERE key=?').bind(key).all<Row>()
  const statements=[db.prepare('UPDATE scans SET json=?, checked=?,error=NULL,lockUntil=0 WHERE key=?').bind(JSON.stringify(quote),saved,key)]
  const sorted=quote.hotels.map(h=>h.nightly).sort((a,b)=>a-b),n=sorted.length
  if(n&&key===JSON.stringify(defaultQuery(f))){
   const median=(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2
   statements.push(db.prepare('INSERT OR IGNORE INTO market(id,key,event,at,min,median,count,partial,channels) VALUES (?,?,?,?,?,?,?,?,?)').bind(key+'@'+quote.at,key,f.id,quote.at,sorted[0],median,n,Number(quote.partial),JSON.stringify(uniqueChannels(quote.hotels))))
  }
  for(const w of watchers.results){const stmt=sample(w.id,w.hotelId,quote);if(stmt)statements.push(stmt)}
  await db.batch(statements)
  return {quote,checked:saved,error:null}
 }catch(e){
  const message=e instanceof Error&&/[\u4e00-\u9fff]/.test(e.message)?e.message:'报价源暂时不可用，请稍后重试'
  await db.prepare('UPDATE scans SET error=?,checked=?,lockUntil=0 WHERE key=?').bind(message,Date.now(),key).run()
  return {...fallback(message),link:(e as {link?:string})?.link}
 }
}
function amount(target:unknown){
 if(typeof target!=='number'||!Number.isFinite(target)||target<1||target>1000000)throw Error('请设置有效的每晚目标价')
 return Math.round(target*100)/100
}
export async function update(a:{action:string,id:string,q:Query,hotelId:string,target:number,active:boolean}){
 const db=database()
 const id=typeof a.id==='string'?a.id:''
 if(a.action==='like'){
  findEvent(id)
  await db.prepare(a.active?'INSERT OR IGNORE INTO bookmarks(event) VALUES(?)':'DELETE FROM bookmarks WHERE event=?').bind(id).run()
 }else if(a.action==='watch'){
  const q=parseQuery(a.q),key=JSON.stringify(q),f=findEvent(q.event),target=amount(a.target)
  const row=await db.prepare('SELECT * FROM scans WHERE key=?').bind(key).first<Scan>()
  const quote:Quote|null=row?.json?JSON.parse(row.json):null
  const hotelId=String(a.hotelId||''),h=match(quote,hotelId)
  if(hotelId&&!h)throw Error('该酒店已不在当前报价中，请刷新')
  const wid=key+'#'+hotelId
  const list=await db.prepare('SELECT id FROM watches').all<Row>()
  if(list.results.length>=20&&!list.results.some(w=>w.id===wid))throw Error('已达到 20 条监控上限，请先删除不用的监控')
  const stmts=[db.prepare('INSERT INTO watches(id,key,params,hotelId,name,target,created) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET target=excluded.target').bind(wid,key,key,hotelId,hotelId?h!.name:f.city+' · 周边最低价',target,Date.now())]
  const stmt=quote&&sample(wid,hotelId,quote)
  if(stmt)stmts.push(stmt)
  await db.batch(stmts)
 }else if(a.action==='target'){
  await db.prepare('UPDATE watches SET target=? WHERE id=?').bind(amount(a.target),id).run()
 }else if(a.action==='delete'){
  await db.batch([db.prepare('DELETE FROM watches WHERE id=?').bind(id),db.prepare('DELETE FROM samples WHERE watchId=?').bind(id)])
 }else throw Error('不支持的操作')
 return state()
}

// Refresh identical stays together. A worker invocation handles a bounded number of searches.
export async function refresh(){
 const db=database(),before=await state()
 const open=before.watches.filter(w=>w.q.checkIn>today())
 const keys=Array.from(new Set(open.filter(w=>Date.now()-w.checked>(w.error?60:300)*minutes).map(w=>JSON.stringify(w.q))))
 const spot=before.featured
 if(spot && Date.now()-spot.checked>(spot.error?60:300)*minutes&&!keys.includes(JSON.stringify(spot.q)))keys.push(JSON.stringify(spot.q))
 const highlights=featuredIds.map(findEvent).filter(f=>f.start>today()).slice(0,4)
 const scanned=await db.prepare("SELECT key,checked,error FROM scans WHERE json IS NULL OR json_extract(json,'$.version')=2").all<Scan>()
 for(const f of highlights){
  const key=JSON.stringify(defaultQuery(f)), item=scanned.results.find(r=>r.key===key)
  if(!keys.includes(key)&&(!item||Date.now()-item.checked>(item.error?60:300)*minutes))keys.push(key)
 }
 const batch=keys.slice(0,3)
 const updates=await Promise.all(batch.map(k=>search(JSON.parse(k),true)))
 await db.prepare('DELETE FROM scans WHERE checked<? AND key NOT IN (SELECT key FROM watches)').bind(Date.now()-7*24*60*minutes).run()
 await db.prepare('DELETE FROM market WHERE at < ?').bind(new Date(Date.now()-31*86400000).toISOString()).run()
 const after=await state()
 const changed=after.watches.filter(w=>{
  const old=before.watches.find(t=>t.id===w.id)
  return old&&w.current&&!w.error&&batch.includes(JSON.stringify(w.q))&&w.at!==old.at&&((hit(w)&&!hit(old))||Math.abs(variation(w)??0)>=10||(!old.current&&old.history.length>0))
 })
 return {featuredChecked:after.featured?.checked??null,active:open.length,attempts:batch.length,remaining:keys.length-batch.length,failed:updates.filter(u=>u.error).length,
  alerts:changed.map(w=>({change:variation(w),status:hit(w)?'达到目标价':before.watches.find(old=>old.id===w.id)?.current?'均价波动':'重新查到报价',festival:findEvent(w.q.event).name,name:w.current?.name,total:w.current?.total,nightly:w.current?.nightly,target:w.target,at:w.at,checkIn:w.q.checkIn,checkOut:w.q.checkOut,partial:w.partial}))}
}
export function allow(request:Request){
 const origin=request.headers.get('origin')
 return (!origin||new URL(request.url).origin===origin)&&request.headers.get('content-type')?.split(';')[0]==='application/json'
}
export const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
