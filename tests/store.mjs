import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readdirSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {roomKey} from '../lib/radar.ts'

// Run the real Worker store and providers with a fresh, private database in
// each test. No Worker credentials, production data or file-backed databases.
const {outputFiles}=await build({
  stdin:{
    contents:"export {env} from 'cloudflare:workers'; export * from './lib/store.ts'",
    resolveDir:fileURLToPath(new URL('../',import.meta.url)),
  },
  platform:'node',format:'esm',bundle:true,write:false,
  plugins:[{name:'memory-d1',setup(b){
    b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'workers',namespace:'fixture'}))
    b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const env={DB:null}'}))
  }}],
})
const bundle='data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64')
const drizzle=new URL('../drizzle/',import.meta.url)
const migrations=readdirSync(drizzle).filter(n=>/^000\d+_.*\.sql$/.test(n)).sort()
let generation=0

function adapter(db){
  class Statement {
    constructor(sql){this.sql=db.prepare(sql);this.values=[]}
    bind(...values){this.values=values;return this}
    first(){return this.sql.get(...this.values)??null}
    all(){return {results:this.sql.all(...this.values)}}
    run(){return {meta:this.sql.run(...this.values)}}
  }
  return {
    prepare:sql=>new Statement(sql),
    batch(statements){
      db.exec('BEGIN IMMEDIATE')
      try{
        const results=statements.map(s=>s.all())
        db.exec('COMMIT')
        return results
      }catch(e){
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
}

const hour=3600000
const q={event:'storm-shenzhen',checkIn:'2026-12-31',checkOut:'2027-01-02',adults:2,radius:5,refundable:false}
const room={action:'watch',q,name:'测试酒店',target:400,rule:{mode:'room',terms:'双床 · 双早 · 含税',limit:10}}
const booked=(ms=2*24*hour)=>({...room,rule:{...room.rule,mode:'booked',original:1200,cost:50,ends:new Date(Date.now()+ms).toISOString()}})
const record=(id,total)=>({action:'record',id,confirm:true,total})

async function fixture(t,respond,bindings={}){
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-27T04:00:00Z')})
  const requests=[]
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    requests.push({url,init})
    if(!respond)throw Error('unexpected provider request')
    return respond(url,init)
  })
  const db=new DatabaseSync(':memory:')
  t.after(()=>{
    db.close()
    if(!respond)assert.deepEqual(requests,[],'manual watch operations must never call providers')
  })
  for(const name of migrations)db.exec(readFileSync(new URL(name,drizzle),'utf8'))
  const reopen=async()=>{
    // A fresh ESM instance must see state through D1, not module variables.
    const store=await import(bundle+'#'+(++generation))
    Object.assign(store.env,bindings,{DB:adapter(db)})
    return store
  }
  return {db,reopen,requests,...await reopen()}
}

test('manual room tracking validates terms and confirmation, locks scope and records exact stay totals',async t=>{
  const {dispatch,state}=await fixture(t)
  await assert.rejects(dispatch({...room,rule:{...room.rule,terms:'  '}}),/房型/)
  const result=await dispatch(room)
  assert.equal(result.feed,false)
  assert.equal(result.watches.length,1)
  const [w]=result.watches
  assert.equal(w.automatic,false)
  assert.equal(w.rule.mode,'room')
  assert.equal(w.rule.terms,room.rule.terms)
  assert.equal(w.rule.source,'自录')
  assert.equal(w.current,null)
  await assert.rejects(dispatch(room),/相同条件/)
  await assert.rejects(dispatch({action:'check',id:w.id}),/未启用/)
  await assert.rejects(dispatch({...record(w.id,700),confirm:false}),/确认/)
  await assert.rejects(dispatch(record(w.id,0)),/金额/)
  assert.equal((await state()).watches[0].history.length,0)

  const above=await dispatch(record(w.id,800.01))
  assert.equal(above.notices.length,0)
  assert.equal(above.watches[0].current.total,800.01)
  t.mock.timers.tick(1)
  const target=await dispatch(record(w.id,800))
  assert.equal(target.notices.length,1)
  assert.match(target.notices[0].kind,/已达目标价/)
  assert.equal(target.watches[0].current.nightly,400)
  assert.deepEqual(target.watches[0].history.map(s=>s.total),[800.01,800])
  t.mock.timers.tick(1)
  assert.equal((await dispatch(record(w.id,800))).notices.length,1)
  await dispatch({action:'target',id:w.id,target:350,rule:{limit:5}})
  t.mock.timers.tick(1)
  const changed=await dispatch(record(w.id,760))
  assert.equal(changed.watches[0].target,350)
  assert.equal(changed.watches[0].rule.limit,5)
  assert.match(changed.notices[0].kind,/同条件降价5%/)
})

test('booked net savings survive a new Worker instance and read and delivery flags stay independent',async t=>{
  const {dispatch,reopen}=await fixture(t)
  const {watches:[w]}=await dispatch(booked())
  assert.equal(w.automatic,false)
  assert.equal(w.rule.cost,50)
  assert.equal((await dispatch(record(w.id,1150))).notices.length,0)
  t.mock.timers.tick(500)
  await dispatch(record(w.id,800))
  const next=await reopen()
  const saved=await next.state()
  assert.equal(saved.notices.length,1)
  const [notice]=saved.notices
  assert.equal(notice.watchId,w.id)
  assert.match(notice.kind,/已达目标价/)
  assert.match(notice.kind,/预计净省 ¥350/)
  assert.match(notice.message,/2 晚总价 ¥800/)
  assert.deepEqual([notice.seen,notice.sent],[0,0])
  const read=await next.dispatch({action:'read',ids:[notice.id]})
  assert.deepEqual([read.notices[0].seen,read.notices[0].sent],[1,0])
  const run=await next.refresh()
  assert.equal(run.automatic,0)
  assert.equal(run.attempts,0)
  assert.equal(run.failed,0)
  assert.deepEqual(run.alerts.map(n=>n.id),[notice.id])
  await next.dispatch({action:'sent',ids:[notice.id]})
  const again=await reopen()
  assert.deepEqual((await again.refresh()).alerts,[])
  const after=await again.state()
  assert.deepEqual([after.notices[0].seen,after.notices[0].sent],[1,1])
  assert.equal(after.run.attempts,0)
})

test('free-cancellation reminder enters at 24 hours once, and tracking closes at the exact deadline',async t=>{
  const {dispatch,refresh,state}=await fixture(t)
  const {watches:[w],notices}=await dispatch(booked(24*hour+1))
  assert.equal(notices.length,0)
  assert.deepEqual((await refresh(true)).alerts,[])
  assert.equal((await state()).run,undefined)
  t.mock.timers.tick(1)
  const due=await refresh()
  assert.equal(due.active,1)
  assert.equal(due.alerts.length,1)
  assert.equal(due.alerts[0].status,'免费取消即将截止')
  assert.match(due.alerts[0].message,/北京时间/)
  t.mock.timers.tick(hour)
  await refresh(true)
  assert.equal((await state()).notices.length,1)
  t.mock.timers.tick(23*hour)
  await assert.rejects(dispatch(record(w.id,400)),/确认|结束/)
  assert.equal((await refresh()).active,0)
  assert.equal((await state()).watches[0].history.length,0)
})

test('immediate deadline notice, room and booked rules coexist, deletion clears only the matching records',async t=>{
  const {dispatch,db,reopen}=await fixture(t)
  await dispatch({action:'like',id:q.event,active:true})
  const {watches:[plain]}=await dispatch(room)
  const saved=await dispatch(booked(12*hour))
  const w=saved.watches.find(item=>item.rule.mode==='booked')
  assert.equal(saved.watches.length,2)
  assert.equal(saved.notices[0].watchId,w.id)
  assert.equal(saved.notices[0].kind,'免费取消即将截止')
  await dispatch(record(plain.id,650))
  await dispatch(record(w.id,750))
  const result=await dispatch({action:'delete',id:w.id})
  assert.deepEqual(result.watches.map(item=>item.id),[plain.id])
  assert.equal(result.watches[0].history[0].total,650)
  assert.deepEqual(result.notices.map(item=>item.watchId),[plain.id])
  for(const [table,col] of [['plans','id'],['watches','id'],['inbox','watchId'],['samples','watchId']]){
    assert.equal(db.prepare('SELECT count(*) AS n FROM '+table+' WHERE '+col+'=?').get(w.id).n,0,table)
  }
  const next=await reopen()
  await assert.rejects(next.dispatch(record(w.id,750)),/移除/)
  assert.deepEqual((await next.state()).likes,[q.event])
  assert.equal((await next.refresh()).active,1)
})

function publicQuote(url){
  const at=new Date().toISOString()
  const coords={latitude:22.701,longitude:113.77}
  const result=structuredContent=>Response.json({result:{structuredContent}},{headers:{date:new Date().toUTCString()}})
  if(url==='https://onebookingonline.com/mcp')return result({
    check_in:q.checkIn,check_out:q.checkOut,nights:2,currency:'CNY',occupancy:{rooms:1,adults:2,children:0},
    freshness:{source:'live',quoted_at:at},partial:false,results:[{
      hotel_id:'A',name:'Search fixture A',hotel:coords,
      price:{total:{currency:'CNY',amount:560.01},taxes_included:true,fees_included:true},
      cheapest_offer_summary:{refundable:true},
    }],
  })
  if(url==='https://mcp.trivago.com/mcp')return result({
    accommodations:[{...coords,accommodation_id:'100-22',accommodation_name:'Search fixture B',
      arrival:q.checkIn,departure:q.checkOut,deals:[{
        advertiser:'Fixture',currency:'CNY',price_per_stay:'¥700',price_per_night:'¥350',
        price_attributes:[{id:'freeCancellation'}],
        deal_url:'https://www.trivago.hk/zh-Hans-CN/lm/test?currencyCode=CNY&search=100-22%3Bdr-20261231-20270102%3Brc-1-2',
      }]}],
  })
  throw Error('unexpected fixture URL')
}

test('public interactive search returns both providers without writing any result to D1 or updating a watch',async t=>{
  const {dispatch,db,requests,refresh,state}=await fixture(t,publicQuote)
  const existing=await dispatch({...room,hotelId:'A'})
  const changes=()=>db.prepare('SELECT total_changes() AS n').get().n
  const before=changes()
  const result=await dispatch({action:'search',q})
  assert.equal(result.error,null)
  assert.deepEqual(result.quote.hotels.map(h=>h.source).sort(),['OBO','trivago'])
  assert.equal(changes(),before)
  assert.deepEqual(await state(),existing)
  assert.equal(requests.length,2)
  for(const {init} of requests)assert.doesNotMatch(init.body,/测试酒店|双床|自录|original|target/)
  const run=await refresh()
  assert.equal(run.attempts,0)
  assert.equal(requests.length,2)
})

test('two distinct manual prices submitted in the same millisecond both survive and signal',async t=>{
  const {dispatch,reopen}=await fixture(t)
  const {watches:[w]}=await dispatch(room)
  const frozen=Date.now()
  await dispatch(record(w.id,1200))
  await dispatch(record(w.id,600))
  assert.equal(Date.now(),frozen,'the client did not wait for the clock to advance')
  const {watches:[after],notices}=await (await reopen()).state()
  assert.deepEqual(after.history.map(p=>p.total),[1200,600])
  assert.equal(after.current.total,600)
  assert.equal(notices.length,1)
  assert.equal(notices[0].watchId,w.id)
  assert.match(notices[0].kind,/已达目标价/)
  assert.match(notices[0].kind,/降价50%/)
})

test('raising the target across a current price notifies immediately without another sample',async t=>{
  const {dispatch,reopen}=await fixture(t)
  const {watches:[w]}=await dispatch(room)
  assert.equal((await dispatch(record(w.id,1000))).notices.length,0)
  t.mock.timers.tick(100)
  const target=value=>({action:'target',id:w.id,target:value,rule:{limit:10}})
  assert.equal((await dispatch(target(499.99))).notices.length,0)
  const changed=await dispatch(target(500))
  assert.equal(changed.notices.length,1)
  assert.equal(changed.notices[0].watchId,w.id)
  assert.match(changed.notices[0].kind,/目标/)
  assert.equal(changed.watches[0].history.length,1)
  await dispatch(target(550))
  t.mock.timers.tick(1)
  await dispatch(record(w.id,990))
  const persisted=await (await reopen()).state()
  assert.equal(persisted.notices.length,1,'no repeat while already within budget')
  assert.deepEqual(persisted.watches[0].history.map(p=>p.total),[1000,990])
})

test('check-in morning still delivers a pending cancellation reminder, without fetching a quote',async t=>{
  const {dispatch,refresh,state}=await fixture(t)
  // Shenzhen local time. No morning run before this one, so the deadline
  // window opened on the previous day while the background job was idle.
  const deadline=Date.parse('2026-12-31T18:00:00+08:00')
  const morning=Date.parse('2026-12-31T01:00:00+08:00')
  const {watches:[w],notices}=await dispatch(booked(deadline-Date.now()))
  assert.equal(notices.length,0)
  t.mock.timers.tick(morning-Date.now())
  const due=await refresh()
  assert.equal(due.attempts,0)
  assert.equal(due.alerts.length,1,'17 hours remain until cancellation closes')
  assert.equal(due.alerts[0].status,'免费取消即将截止')
  const persisted=await state()
  assert.equal(persisted.notices[0].watchId,w.id)
  assert.equal(persisted.watches[0].history.length,0)
  await dispatch({action:'sent',ids:[due.alerts[0].id]})
  assert.deepEqual((await refresh()).alerts,[])
  t.mock.timers.tick(deadline-Date.now())
  assert.deepEqual((await refresh()).alerts,[])
  assert.equal((await state()).notices.length,1)
})

const licensed={
  hotelId:'H1',roomId:'R1',planId:'P1',status:'available',name:'授权源测试酒店',
  room:'标准间',bed:'双床',board:'双早',advertiser:'测试渠道',latitude:22.701,longitude:113.77,
  currency:'CNY',taxesAndFeesIncluded:true,totalFen:100000,refundable:true,
  freeCancellationUntil:'2026-12-30T08:00:00.000Z',penalty:'逾期扣首晚',payment:'at_property',
  eligibility:'public',bookingUrl:'https://booking.example.invalid/fixture',
}
const signature=roomKey({...licensed,source:'授权源',id:'feed:H1',refund:true,included:true,
  deadline:licensed.freeCancellationUntil,payment:'到店付',eligibility:'公开价'})
const locked={...room,hotelId:'feed:H1',rule:{...room.rule,signature}}
async function licensedStore(t){
  const bindings={RAVE_FEED_URL:'https://feed.example.invalid/rates',RAVE_FEED_KEY:'test.fixture'}
  let snapshot={}
  const store=await fixture(t,(_url,init)=>Response.json({
    query:JSON.parse(init.body),quotedAt:new Date().toISOString(),complete:true,cached:false,
    offers:[licensed],...snapshot,
  }),bindings)
  t.after(()=>{
    for(const {url,init} of store.requests){
      assert.equal(url,bindings.RAVE_FEED_URL)
      assert.equal(init.headers.Authorization,'Bearer '+bindings.RAVE_FEED_KEY)
      assert.doesNotMatch(init.body,/signature|terms|target|original|bookingUrl/)
    }
  })
  return {...store,setSnapshot:value=>{snapshot=value}}
}

test('licensed room is persisted on creation, repriced by the scheduler and deduplicated on replay',async t=>{
  const {dispatch,refresh,reopen,setSnapshot,requests}=await licensedStore(t)
  const saved=await dispatch(locked)
  const [w]=saved.watches
  assert.equal(saved.feed,true)
  assert.equal(w.automatic,true)
  assert.equal(w.current.source,'授权源')
  assert.equal(w.current.url,'')
  assert.equal(w.current.total,1000)
  assert.equal(w.history.length,1)
  assert.equal(saved.notices.length,0)
  await assert.rejects(dispatch(record(w.id,1)),/确认/)
  assert.equal((await refresh()).attempts,0)
  assert.equal(requests.length,1)

  t.mock.timers.tick(6*hour)
  const offers=[{...licensed,planId:'P2',totalFen:10000},{...licensed,totalFen:80000}]
  setSnapshot({offers,quotedAt:new Date().toISOString()})
  const next=await reopen()
  const run=await next.refresh()
  assert.equal(run.attempts,1)
  assert.equal(run.failed,0)
  assert.equal(run.alerts.length,1)
  assert.match(run.alerts[0].status,/同条件降价20%/)
  assert.match(run.alerts[0].status,/已达目标价/)
  t.mock.timers.tick(1000)
  const replay=await next.dispatch({action:'check',id:w.id})
  assert.deepEqual(replay.watches[0].history.map(h=>h.total),[1000,800])
  assert.equal(replay.watches[0].current.nightly,400)
  assert.equal(replay.notices.length,1)
  assert.equal(requests.length,3)
})

test('changed terms, sold-out rooms and invalid feed data never replace history with zero or signal a price drop',async t=>{
  const {dispatch,refresh,state,setSnapshot,db}=await licensedStore(t)
  const {watches:[w]}=await dispatch(locked)
  for(const [offers,reason,failed] of [
    [[{...licensed,bed:'大床',totalFen:20000}],/房型或条款变化/,0],
    [[{hotelId:'H1',roomId:'R1',planId:'P1',status:'sold_out'}],/未查到匹配报价/,0],
    [[{...licensed,totalFen:undefined}],/查询异常/,1],
    [[{...licensed,totalFen:0}],/查询异常/,1],
  ]){
    t.mock.timers.tick(6*hour)
    setSnapshot({offers})
    const run=await refresh()
    assert.equal(run.attempts,1)
    assert.equal(run.failed,failed)
    assert.deepEqual(run.alerts,[])
    const saved=await state()
    const [current]=saved.watches
    assert.match(current.reason,reason)
    assert.equal(current.current,null)
    assert.equal(current.lastAt,w.at)
    assert.deepEqual(current.history,w.history)
    assert.equal(saved.notices.length,0)
    assert.equal(db.prepare('SELECT count(*) AS n FROM samples').get().n,1)
  }
})
