import {beforeEach, test} from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {closed, defaultQuery, hit, nights, roomKey, saving, stale, variation} from '../lib/radar.ts'
import {fetchFeed} from '../lib/feed.ts'

// The Worker resolves extensionless TS imports. Bundle only this pure module in
// memory so Node exercises the same source without writing intermediate files.
const {outputFiles} = await build({
  entryPoints:[new URL('../lib/monitor.ts',import.meta.url).pathname],
  bundle:true, write:false, platform:'node', format:'esm',
})
const {readRule, chooseRate, signal} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))

const at = '2026-12-27T04:00:00.000Z'
const earlier = '2026-12-27T03:00:00.000Z'
const zone = '+08:00'
beforeEach(t => { t.mock.method(Date,'now',()=>Date.parse(at)) })
const stay=defaultQuery({id:'event',start:'2026-12-31',end:'2027-01-01'})

function rate(total=1000,patch={}) {
  return {
    id:'feed:H',source:'授权源',name:'测试酒店',roomId:'room-1',planId:'plan-1',
    advertiser:'授权渠道',room:'豪华房',bed:'双床',board:'含两份早餐',refund:true,
    included:true,deadline:'2026-12-30T10:00:00.000Z',penalty:'截止后收首晚',
    payment:'到店付',eligibility:'公开价',at,nightly:Math.round(total*50)/100,total,
    ...patch,
  }
}
const baseRule={
  mode:'booked',terms:'豪华双床，含两份早餐',ends:'2026-12-30T18:00:00+08:00',
  original:1200,cost:50,limit:10,signature:roomKey(rate()),
}
function watch(mode='room',patch={}) {
  const hotelId=mode==='area'?'':'feed:H'
  const rule=readRule({...baseRule,mode},hotelId,stay.checkIn,zone)
  return {hotelId,rule,q:stay,target:400,at,current:rate(),history:[],error:null,partial:false,...patch}
}
function priced(previous,next,patch={}) {
  const current=rate(next)
  return watch('room',{current,history:[rate(previous,{at:earlier}),current],...patch})
}
const snapshot=(hotels,partial=false)=>({hotels,at,partial,link:'',cached:false})

test('cross-year festival uses both performance nights and no extra checkout night',()=>{
  assert.equal(stay.checkIn,'2026-12-31')
  assert.equal(stay.checkOut,'2027-01-02')
  assert.equal(nights(stay),2)
  assert.match(signal(watch(),rate(800),null).message,/2 晚总价 ¥800/)
})

test('readRule rejects a monitor with the wrong scope or missing lock data',()=>{
  for(const [mode,id] of [['area','feed:H'],['hotel',''],['room',''],['booked',''],['bad','']]){
    assert.throws(()=>readRule({...baseRule,mode},id,stay.checkIn,zone))
  }
  for(const patch of [{terms:'   '},{signature:''},{original:0},{cost:-1},{limit:0},{limit:101},{limit:NaN}]){
    assert.throws(()=>readRule({...baseRule,...patch},'feed:H',stay.checkIn,zone))
  }
})

test('readRule checks the booking cutoff against the local check-in day',()=>{
  const booked=ends=>readRule({...baseRule,ends},'feed:H',stay.checkIn,'+09:00')
  for(const ends of [earlier,at,'not a date','2026-12-31T15:00:00Z'])assert.throws(()=>booked(ends))
  assert.equal(booked('2026-12-31T14:59:59Z').source,'授权源')
})

test('hotel and area rules discard booking data and never pretend to lock one plan',()=>{
  for(const mode of ['area','hotel']){
    const {rule}=watch(mode)
    assert.equal(rule.signature,'')
    assert.equal(rule.original,0)
    assert.equal(rule.cost,0)
    assert.equal(rule.ends,'')
  }
})

test('roomKey includes all known terms and excludes price, timestamp and booking link',()=>{
  const key=roomKey(rate())
  assert.ok(key)
  assert.equal(roomKey(rate(850,{at:earlier,url:'https://booking.example.invalid'})),key)
  for(const prop of ['id','source','advertiser','roomId','planId','room','bed','board','deadline','payment','penalty','eligibility']){
    assert.equal(roomKey(rate(500,{[prop]:' '})),'',prop)
    assert.notEqual(roomKey(rate(500,{[prop]:'changed'})),key,prop)
  }
  for(const patch of [{refund:null},{included:false},{included:null},{bed:undefined}])assert.equal(roomKey(rate(500,patch)),'')
  assert.ok(roomKey(rate(500,{refund:false,deadline:undefined})))
})

test('chooseRate skips cheaper hotels, plans and room types when exact terms were locked',()=>{
  const alternatives=[rate(100,{id:'feed:X'}),rate(200,{roomId:'room-2'}),rate(300,{planId:'plan-2'}),
    rate(400,{bed:'大床'}),rate(500,{board:'无早餐'}),rate(600,{payment:'预付'}),rate(700,{refund:false})]
  for(const mode of ['room','booked']){
    assert.equal(chooseRate(watch(mode),snapshot(alternatives)).reason,'房型或条款变化')
    assert.equal(chooseRate(watch(mode),snapshot([...alternatives,rate(980)])).best.total,980)
  }
})

test('chooseRate with partial coverage suppresses market movements and keeps a verified exact match',()=>{
  for(const mode of ['area','hotel'])assert.equal(chooseRate(watch(mode),snapshot([rate(500)],true)).reason,'本轮覆盖不全')
  for(const mode of ['room','booked']){
    assert.equal(chooseRate(watch(mode),snapshot([rate(500)],true)).best.total,500)
    assert.equal(chooseRate(watch(mode),snapshot([],true)).reason,'本轮覆盖不全')
    assert.equal(chooseRate(watch(mode),snapshot([])).reason,'本轮未查到匹配报价')
  }
})

test('area and hotel minimums include only tax-inclusive rates in scope',()=>{
  const quote=snapshot([rate(100,{included:false}),rate(200,{included:null}),rate(300,{id:'feed:X'}),rate(450),rate(400,{room:'套房'})])
  assert.equal(chooseRate(watch('area'),quote).best.total,300)
  assert.equal(chooseRate(watch('hotel'),quote).best.total,400)
  assert.equal(chooseRate(watch('hotel'),snapshot([rate(300,{id:'feed:X'})])).best,undefined)
})

test('9.96 percent never triggers a 10 percent signal in either direction',()=>{
  for(const next of [1099.6,900.4]){
    assert.equal(Math.abs(variation(priced(1000,next))),9.96)
    assert.equal(signal(watch(),rate(next),rate(1000)),null)
  }
  assert.match(signal(watch(),rate(1100),rate(1000)).kind,/涨价10%/)
  assert.match(signal(watch(),rate(900),rate(1000)).kind,/降价10%/)
})

test('a custom fractional threshold includes equality without display rounding',()=>{
  const w=watch()
  w.rule.limit=5.25
  assert.equal(signal(w,rate(947.51),rate(1000)),null)
  assert.match(signal(w,rate(947.50),rate(1000)).kind,/降价5.25%/)
})

test('hit and signal use total cents, even when the rounded nightly average is exactly at budget',()=>{
  const q={...stay,checkOut:'2027-01-03'}
  const w=watch('room',{q,target:100,current:rate(300.01,{nightly:100})})
  assert.equal(hit(w),false)
  assert.equal(signal(w,w.current,null),null)
  const equal=rate(300,{nightly:100})
  assert.equal(hit({...w,current:equal}),true)
  assert.match(signal(w,equal,null).kind,/已达目标价/)
  assert.equal(signal(w,equal,equal),null)
})

test('market and hotel prices can cross a goal without triggering like-for-like comparisons',()=>{
  for(const mode of ['area','hotel']){
    const w=watch(mode)
    assert.equal(signal(w,rate(850),rate(1000)),null)
    assert.equal(variation(priced(1000,850,{rule:w.rule})),null)
    assert.match(signal(w,rate(799),rate(1000)).kind,mode==='area'?/周边出现预算内报价/:/已达目标价/)
  }
})

test('a recovered quote may notify without a price change, a continuous quote does not repeat',()=>{
  assert.equal(signal(watch(),rate(),rate()),null)
  assert.match(signal(watch(),rate(),rate(),true).kind,/重新查到报价/)
})

test('booked savings deduct cancellation and switching costs before notifying',()=>{
  const w=watch('booked')
  assert.equal(saving(w.rule,1150),0)
  assert.equal(saving(w.rule,1150.01),-0.01)
  assert.equal(signal(w,rate(1150),null),null)
  assert.equal(signal(w,rate(1150.01),null),null)
  assert.match(signal(w,rate(1149.99),null).kind,/预计净省 ¥0\.01/)
  assert.equal(signal(w,rate(1149.99),rate(1149.99)),null)
  assert.equal(signal(w,rate(1149.99),rate(1100)),null)
})

test('a single booked signal reports budget crossing, exact price drop and net savings',()=>{
  const r=signal(watch('booked'),rate(800),rate(1000))
  assert.match(r.kind,/已达目标价/)
  assert.match(r.kind,/同条件降价20%/)
  assert.match(r.kind,/预计净省 ¥350/)
  assert.match(r.message,/取消时限/)
})

test('booked monitors stop exactly at the free cancellation deadline',()=>{
  const w=priced(1000,500,{rule:watch('booked').rule})
  w.rule.ends='2026-12-27T04:00:00.001Z'
  assert.equal(hit(w),true)
  assert.equal(variation(w),-50)
  for(const ends of [at,earlier]){
    w.rule.ends=ends
    assert.equal(closed(w),true)
    assert.equal(hit(w),false)
    assert.equal(variation(w),null)
    assert.equal(signal(w,rate(500),rate(1000),true),null)
  }
})

test('an invalid, future or twelve-hour-old timestamp never qualifies as a current rate',()=>{
  for(const stamp of [null,'','invalid','2026-12-27T04:00:00.001Z','2026-12-26T16:00:00.000Z']){
    // Match the last sample timestamp too, so the test cannot pass just because
    // the current quote and history have different timestamps.
    const current=rate(500,{at:stamp})
    const w=priced(1000,500,{at:stamp,current,history:[rate(1000,{at:earlier}),current]})
    assert.equal(stale(w),true)
    assert.equal(hit(w),false)
    assert.equal(variation(w),null)
  }
})

test('stale, failed, missing or checked-in watches are ineligible for price signals',()=>{
  for(const patch of [{at:'2026-12-26T04:00:00Z'},{error:'不可用'},{current:null},{q:{...stay,checkIn:'2026-12-27'}}]){
    const w=priced(1000,500,patch)
    assert.equal(variation(w),null)
    assert.equal(hit(w),false)
  }
  assert.equal(variation(priced(1000,500,{at:earlier})),null)
  assert.equal(variation(watch()),null)
})

const offer={
  hotelId:'H',roomId:'room-1',planId:'plan-1',status:'available',name:'测试酒店',
  room:'豪华房',bed:'双床',board:'含两份早餐',advertiser:'授权渠道',
  latitude:22.71,longitude:113.77,currency:'CNY',taxesAndFeesIncluded:true,totalFen:100000,
  refundable:true,freeCancellationUntil:'2026-12-30T18:00:00+08:00',penalty:'截止后收首晚',
  payment:'at_property',eligibility:'public',bookingUrl:'https://book.example.invalid/rate',
}
const cheaperRoom={...offer,roomId:'room-2',room:'普通房',totalFen:30000}
const cheaperPlan={...offer,planId:'plan-2',board:'不含早餐',totalFen:60000}
function mockFeed(t){
  let next
  t.mock.method(globalThis,'fetch',async (_url,init)=>Response.json({
    query:JSON.parse(init.body),cached:false,...next,
  }))
  return (offers,complete=true,quotedAt=at)=>{
    next={offers,complete,quotedAt}
    return fetchFeed(stay,{id:stay.event,lat:22.7,lng:113.77},{url:'https://feed.example.invalid/rates',key:'fixture'})
  }
}

test('feed to monitor keeps each room and plan, including reordered and partially returned results',async t=>{
  const fetchQuote=mockFeed(t)
  const first=await fetchQuote([offer,cheaperPlan,cheaperRoom],true,earlier)
  assert.equal(first.hotels.length,3)
  assert.deepEqual(first.hotels.map(h=>h.id),['feed:H','feed:H','feed:H'])
  assert.equal(new Set(first.hotels.map(roomKey)).size,3)
  const initial=first.hotels.find(h=>h.roomId==='room-1' && h.planId==='plan-1')
  const signature=roomKey(initial)
  const updated={...offer,totalFen:80000,bookingUrl:'https://book.example.invalid/new',freeCancellationUntil:'2026-12-30T10:00:00Z'}
  const full=await fetchQuote([cheaperRoom,updated,cheaperPlan])
  const partial=await fetchQuote([cheaperRoom,updated],false)
  assert.equal(chooseRate(watch('hotel'),full).best.total,300)
  assert.equal(chooseRate(watch('hotel'),partial).best,undefined)
  for(const mode of ['room','booked']){
    const rule=readRule({...baseRule,mode,signature},initial.id,stay.checkIn,zone)
    const w=watch(mode,{rule})
    for(const quote of [full,partial]){
      const best=chooseRate(w,quote).best
      assert.equal(best.total,800)
      assert.equal(best.url,updated.bookingUrl)
      assert.equal(best.deadline,initial.deadline)
      assert.match(signal(w,best,initial).kind,/同条件降价20%/)
    }
  }
})

test('feed to monitor does not substitute a different room when the selected rate changes or disappears',async t=>{
  const fetchQuote=mockFeed(t)
  const first=await fetchQuote([offer],true,earlier)
  const signature=roomKey(first.hotels[0])
  const w=watch('booked',{rule:readRule({...baseRule,signature},'feed:H',stay.checkIn,zone)})
  for(const patch of [
    {status:'sold_out'},{freeCancellationUntil:'2026-12-29T18:00:00+08:00'},
    {penalty:'截止后收全款'},{advertiser:'其他渠道'},{bed:'大床'},{payment:'prepay'},
  ]){
    const quote=await fetchQuote([cheaperRoom,cheaperPlan,{...offer,...patch}])
    assert.equal(chooseRate(w,quote).reason,'房型或条款变化')
  }
  const empty=await fetchQuote([])
  assert.equal(chooseRate(w,empty).reason,'本轮未查到匹配报价')
  await assert.rejects(fetchQuote([],false),/未完整/)
})

test('calendar uses absolute local deadline and only future alarms, folds UTF-8 and escapes labels',async()=>{
 const {deadlineCalendar}=await import('../lib/deadline.ts')
 const w={...watch('booked'),id:'private-id',name:'双床,房;\r\nBEGIN:VEVENT'+'电音节'.repeat(18)}
 const end=Date.parse(w.rule.ends)
 const ics=deadlineCalendar(w,end-26*3600000)
 assert.match(ics,/DTSTART:20261230T100000Z/)
 assert.match(ics,/TRIGGER:-P1D/)
 assert.match(ics,/TRIGGER:-PT2H/)
 assert.equal(ics.split('\r\nBEGIN:VEVENT').length,2)
 assert.ok(ics.split('\r\n').every(line=>Buffer.byteLength(line)<=75))
 assert.ok(ics.replaceAll('\r\n ','').includes('双床\\,房\\;\\nBEGIN:VEVENT'))
 assert.doesNotMatch(ics,/1200|豪华双床/)
 assert.doesNotMatch(deadlineCalendar(w,end-4*3600000),/TRIGGER:-P1D/)
 assert.match(deadlineCalendar(w,end-600000),/TRIGGER:-PT1M/)
 assert.equal(deadlineCalendar(w,end),'')
})
