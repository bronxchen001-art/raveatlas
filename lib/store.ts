import {env} from 'cloudflare:workers'
import {combined} from './providers'
import {findEvent} from './events'
import {parseQuery,offset,closed,nights,expired,hit,type Profile,type Query,type Hotel,type Quote,type Sample,type Watch,type Notice,type Rule} from './radar'
import {chooseRate,signal,preset,numberIn,clean,readRule} from './monitor'
import {fetchFeed} from './feed'
import {rooms} from './rooms'

const minute=60000
const database=()=>{if(!env.DB)throw Error('尚未连接数据库');return env.DB}
function config(){
 const {RAVE_FEED_URL:url,RAVE_FEED_KEY:key}=env as unknown as Record<string,string>
 return url&&key&&url.startsWith('https://')?{url,key}:null
}
type Row={id:string,params:string,hotelId:string,name:string,target:number,created:number,settings:string|null,last:string|null,problem:string|null,checked:number}
const watchSql='SELECT w.*,p.settings,p.last,p.checked,p.problem FROM watches w LEFT JOIN plans p ON w.id=p.id'
function unpack(r:Row,history:Sample[]=[]):Watch{
 const rule:Rule=r.settings?JSON.parse(r.settings):preset(r.hotelId)
 const h:Hotel|null=r.last?JSON.parse(r.last):null
 const current=h&&!r.problem?h:null
 return {id:r.id,q:JSON.parse(r.params),hotelId:r.hotelId,name:r.name,target:r.target,created:r.created,rule,
  current,at:current?.at||null,lastAt:h?.at,checked:r.checked||0,error:r.problem?.startsWith('查询异常')?r.problem:null,
  reason:r.problem||'',partial:r.problem==='本轮覆盖不全',automatic:!!config()&&(!r.hotelId||r.hotelId.startsWith('feed:')),history}
}
export async function state():Promise<Profile>{
 const db=database()
 const [likes,rows,points,notices,runs]=await db.batch([
  db.prepare('SELECT event FROM bookmarks'),
  db.prepare(watchSql+' ORDER BY w.created DESC'),
  db.prepare('SELECT * FROM (SELECT *,row_number() OVER (PARTITION BY watchId ORDER BY at DESC,rowid DESC) AS n FROM samples) WHERE n<=60 ORDER BY at,n DESC'),
  db.prepare('SELECT * FROM inbox ORDER BY created DESC LIMIT 100'),
  db.prepare("SELECT finished,failed,attempts FROM runs WHERE id='background'")
 ])
 const list=points.results as unknown as (Sample&{watchId:string})[]
 const watches=(rows.results as unknown as Row[]).map(r=>unpack(r,list.filter(s=>s.watchId===r.id).map(({at,total,nightly,hotel})=>({at,total,nightly,hotel}))))
 return {likes:likes.results.map(r=>String((r as {event:string}).event)),watches,notices:notices.results as unknown as Notice[],
  feed:!!config(),run:runs.results[0] as Profile['run']}
}
async function get(id:string){
 const row=await database().prepare(watchSql+' WHERE w.id=?').bind(id).first<Row>()
 if(!row)throw Error('这条追价已移除')
 return unpack(row)
}
const notice=(id:string,w:Watch,kind:string,message:string)=>
 database().prepare('INSERT OR IGNORE INTO inbox(id,watchId,kind,message,created) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM watches WHERE id=?)').bind(id,w.id,kind,message,Date.now(),w.id)
async function problem(id:string,reason:string){
 await database().prepare('UPDATE plans SET checked=?,problem=?,lockUntil=0 WHERE id=?').bind(Date.now(),reason,id).run()
}
// Only verified personal inputs and the explicitly licensed feed enter this path.
async function record(w:Watch,h:Hotel){
 if(!h.at||closed(w))throw Error('该追价已结束')
 const db=database(),r=await db.prepare('SELECT last,problem FROM plans WHERE id=?').bind(w.id).first<{last:string|null,problem:string|null}>()
 if(!r)throw Error('追价不存在')
 const previous:Hotel|null=r.last?JSON.parse(r.last):null
 if(h.source&&previous?.at&&Date.parse(previous.at)>=Date.parse(h.at)){
  await problem(w.id,Date.parse(previous.at)===Date.parse(h.at)?'':'返回了较早报价')
  return
 }
 const alert=signal(w,h,previous,r.problem==='本轮未查到匹配报价'&&!!previous)
 const key=w.id+'@'+h.at+(h.source?'':'#'+crypto.randomUUID())
 const statements=[
  db.prepare('UPDATE plans SET last=?,checked=?,problem=NULL,lockUntil=0 WHERE id=?').bind(JSON.stringify({...h,url:'',image:'',offers:undefined}),Date.now(),w.id),
  db.prepare('INSERT OR IGNORE INTO samples(id,watchId,at,nightly,total,hotel) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM watches WHERE id=?)').bind(key,w.id,h.at,h.nightly,h.total,h.name,w.id)
 ]
 if(alert)statements.push(notice(key,w,alert.kind,alert.message))
 await db.batch(statements)
}
async function lock(id:string){
 const now=Date.now()
 return (await database().prepare('UPDATE plans SET lockUntil=? WHERE id=? AND lockUntil<?').bind(now+45000,id,now).run()).meta.changes>0
}
async function saveFeed(w:Watch,quote:Quote){
 const {best,reason}=chooseRate(w,quote)
 if(!best)return problem(w.id,reason||'本轮未查到匹配报价')
 if(expired(best.at||''))return problem(w.id,'报价超过 30 分钟，需核实')
 await record(w,best)
}
async function checkGroup(group:Watch[],q:Query){
 const cfg=config()
 if(!cfg)return null
 const claimed:Watch[]=[]
 for(const w of group)if(await lock(w.id))claimed.push(w)
 try{
  const quote=await fetchFeed(q,findEvent(q.event),cfg)
  for(const w of claimed)await saveFeed(w,quote)
  return quote
 }catch{
  for(const w of claimed)await problem(w.id,'查询异常，等待重试')
  throw Error('授权报价源暂时不可用')
 }
}
export async function search(input:Query){
 const q=parseQuery(input),f=findEvent(q.event)
 try{
  const group=config()?(await state()).watches.filter(w=>w.automatic&&!closed(w)&&JSON.stringify(w.q)===JSON.stringify(q)):[]
  const licensed=config()?checkGroup(group,q).then(x=>{if(!x)throw Error();return x}):undefined
  return {quote:await combined(q,f,licensed),error:null,checked:Date.now()}
 }catch(e){
  return {quote:null,error:e instanceof Error&&/[\u4e00-\u9fff]/.test(e.message)?e.message:'查询失败，请稍后再试',checked:Date.now()}
 }
}

type Input={action:string,id:string,q:Query,hotelId:string,name:string,target:number,active:boolean,rule:Rule,total:number,confirm:boolean,ids:string[],offerId?:string}
export async function dispatch(a:Input){
 if(a.action==='search')return search(a.q)
 if(a.action==='rooms')return rooms({q:parseQuery(a.q),hotelId:a.hotelId,offerId:a.offerId})
 return update(a)
}
export async function update(a:Input){
 const db=database(),id=typeof a.id==='string'?a.id:''
 if(a.action==='like'){
  findEvent(id)
  await db.prepare(a.active?'INSERT OR IGNORE INTO bookmarks(event) VALUES(?)':'DELETE FROM bookmarks WHERE event=?').bind(id).run()
 }else if(a.action==='watch'){
  const q=parseQuery(a.q),f=findEvent(q.event),key=JSON.stringify(q),target=numberIn(a.target,1000000)
  const label=clean(a.name,65)
  const hotelId=a.rule?.mode==='area'?'':clean(a.hotelId,500)||'manual:'+label
  const rule=readRule(a.rule,hotelId,q.checkIn,offset(f))
  if(hotelId&&!label)throw Error('请填写方便你辨认的酒店备注')
  const name=hotelId?label:f.city+' · 周边低价'
  const existing=(await state()).watches
  if(existing.length>=20)throw Error('最多追踪 20 项，请先移除不用的记录')
  const wid=crypto.randomUUID()
  if(existing.some(w=>JSON.stringify(w.q)===key&&w.hotelId===hotelId&&w.rule.mode===rule.mode&&(w.rule.signature||w.rule.terms)===(rule.signature||rule.terms)))throw Error('相同条件已保存，请在酒店雷达查看')
  await db.batch([
   db.prepare('INSERT INTO watches(id,key,params,hotelId,name,target,created) VALUES(?,?,?,?,?,?,?)').bind(wid,key,key,hotelId,name,target,Date.now()),
   db.prepare('INSERT INTO plans(id,settings) VALUES(?,?)').bind(wid,JSON.stringify(rule))
  ])
  const w=await get(wid)
  if(w.automatic)await checkGroup([w],q).catch(()=>{})
  await deadlines([w])
 }else if(a.action==='record'){
  const w=await get(id)
  if(w.automatic||a.confirm!==true||closed(w))throw Error('请确认自有记录符合全部条件')
  const total=numberIn(a.total,30000000)
  if(!await lock(id))throw Error('正在记录，请稍后重试')
  const h:Hotel={name:clean(a.name,65)||w.name,id:w.hotelId||'personal',total,nightly:Math.round(total*100/nights(w.q))/100,at:new Date().toISOString(),refund:null,room:'',board:'',included:true,stars:0,km:0,image:'',url:'',advertiser:'个人记录'}
  await record(w,h)
 }else if(a.action==='check'){
  const w=await get(id)
  if(closed(w)||!w.automatic)throw Error('当前未启用后台报价')
  await checkGroup([w],w.q)
 }else if(a.action==='target'){
  const w=await get(id)
  const rule={...w.rule,limit:numberIn(a.rule.limit,100)}
  const target=numberIn(a.target,1000000)
  const changes=[db.prepare('UPDATE watches SET target=? WHERE id=?').bind(target,id),
   db.prepare('UPDATE plans SET settings=? WHERE id=?').bind(JSON.stringify(rule),id)]
  if(!hit(w)&&hit({...w,target}))changes.push(notice(id+'#goal'+w.at+'-'+target,w,'已达到新目标价','本次记录均价 ¥'+w.current!.nightly+' / 晚，目标 ¥'+target+' / 晚'))
  await db.batch(changes)
 }else if(a.action==='read'||a.action==='sent'){
  if(!Array.isArray(a.ids)||a.ids.length>100)throw Error('提醒无效')
  if(a.ids.length)await db.batch(a.ids.map(i=>db.prepare(a.action==='read'?'UPDATE inbox SET seen=1 WHERE id=?':'UPDATE inbox SET sent=1 WHERE id=?').bind(i)))
 }else if(a.action==='delete'){
  await db.batch([db.prepare('DELETE FROM watches WHERE id=?').bind(id),db.prepare('DELETE FROM plans WHERE id=?').bind(id),db.prepare('DELETE FROM samples WHERE watchId=?').bind(id),db.prepare('DELETE FROM inbox WHERE watchId=?').bind(id)])
 }else throw Error('不支持的操作')
 return state()
}
async function deadlines(watches:Watch[]){
 const checks=watches.filter(w=>w.rule.ends&&Date.parse(w.rule.ends)>Date.now()&&Date.parse(w.rule.ends)-Date.now()<=24*60*minute)
 if(checks.length)await database().batch(checks.map(w=>notice(w.id+'#deadline',w,'免费取消即将截止','请在 '+new Date(w.rule.ends).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+'（北京时间）前核对原订单。')))
}
export async function refresh(interactive=false){
 const db=database()
 // V2 caches contain mixed, unlicensed search results. Never read or reuse them.
 await db.batch([db.prepare('DELETE FROM scans'),db.prepare('DELETE FROM market'),
 db.prepare("INSERT OR IGNORE INTO plans(id,settings) SELECT id,CASE WHEN hotelId='' THEN ? ELSE ? END FROM watches").bind(JSON.stringify(preset('')),JSON.stringify(preset('x')))])
 const watches=(await state()).watches
 const open=watches.filter(w=>!closed(w))
 await deadlines(watches)
 const groups=new Map<string,Watch[]>()
 for(const w of open)if(w.automatic&&Date.now()-w.checked>(w.error?60:300)*minute){
  const key=JSON.stringify(w.q)
  groups.set(key,[...(groups.get(key)||[]),w])
 }
 const batch=Array.from(groups.values()).slice(0,3)
 const results=await Promise.allSettled(batch.map(g=>checkGroup(g,g[0].q)))
 const failed=results.filter(r=>r.status==='rejected').length
 if(!interactive)await db.prepare("INSERT OR REPLACE INTO runs(id,finished,failed,attempts) VALUES ('background',?,?,?)").bind(Date.now(),failed,batch.length).run()
 const after=await state()
 const alerts=(after.notices||[]).filter(n=>!n.sent&&n.created>Date.now()-86400000).flatMap(n=>{
  const w=watches.find(x=>x.id===n.watchId&&(n.id.endsWith('#deadline')?Date.parse(x.rule.ends)>Date.now():!closed(x)))
  return w?[{id:n.id,status:n.kind,festival:findEvent(w.q.event).name,name:w.name,checkIn:w.q.checkIn,checkOut:w.q.checkOut,at:new Date(n.created).toISOString(),target:w.target,message:n.message}]:[]
 })
 return {active:open.length,automatic:open.filter(w=>w.automatic).length,attempts:batch.length,failed,remaining:groups.size-batch.length,alerts}
}
export function allow(request:Request){
 const origin=request.headers.get('origin')
 return (!origin||new URL(request.url).origin===origin)&&request.headers.get('content-type')?.split(';')[0]==='application/json'
}
export const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
