import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fetchFeed} from '../lib/feed.ts'

const config = {url:'https://feed.example.invalid/rates',key:'fixture.secret'}
const iso = ms => new Date(Date.now()+ms).toISOString()
const day = 86400000
const f = {id:'test-event',lat:22.7,lng:113.77}
const q = {event:f.id,checkIn:iso(10*day).slice(0,10),checkOut:iso(12*day).slice(0,10),adults:2,radius:5,refundable:false}
const quotedAt = iso(-1000)
const offer = {
  hotelId:'H1',roomId:'R1',planId:'P1',status:'available',name:'测试酒店',room:'标准房',
  bed:'双床',board:'双早',advertiser:'测试渠道',latitude:22.71,longitude:113.77,
  stars:4,rating:8.5,currency:'CNY',taxesAndFeesIncluded:true,totalFen:56001,
  refundable:true,freeCancellationUntil:iso(9*day),penalty:'截止后收首晚房费',payment:'at_property',
  eligibility:'public',bookingUrl:'https://booking.example.invalid/deal/p1',
}
const sold = {status:'sold_out',hotelId:'H2',roomId:'R1',planId:'P1'}
const payload = query => ({query,quotedAt,complete:true,cached:false,offers:[offer]})

// No live requests. Restore fetch even when the implementation rejects bad input.
async function run(reply,query=q,settings=config) {
  const saved = globalThis.fetch
  let calls = 0
  try {
    globalThis.fetch = async (url,options) => {
      assert.equal(++calls,1)
      assert.equal(url,config.url)
      assert.equal(options.method,'POST')
      assert.equal(options.redirect,'manual')
      assert.equal(options.headers.Authorization,'Bearer '+config.key)
      assert.equal(options.headers['Content-Type'],'application/json')
      assert.ok(options.signal instanceof AbortSignal)
      const request = JSON.parse(options.body)
      assert.deepEqual(request,{version:1,event:f.id,checkIn:q.checkIn,checkOut:q.checkOut,adults:2,rooms:1,
        children:0,currency:'CNY',latitude:f.lat,longitude:f.lng,radiusKm:5,refundableOnly:query.refundable,minRating:query.score??0})
      const result = reply(payload(request),options)
      return result instanceof Response ? result : Response.json(result)
    }
    return await fetchFeed(query,f,settings)
  } finally {globalThis.fetch = saved}
}

test('feed preserves distinct plans, exact totals, terms, location and channel',async()=>{
  const second = {...offer,planId:'P2',totalFen:42200,refundable:false,freeCancellationUntil:null,payment:'prepay'}
  const r = await run(p=>({...p,cached:true,complete:false,offers:[offer,second,sold]}))
  assert.equal(r.at,quotedAt)
  assert.equal(r.partial,true)
  assert.equal(r.cached,true)
  assert.equal(r.hotels.length,2)
  const [a,b] = r.hotels
  assert.equal(a.id,b.id)
  assert.equal(a.planId,'P2')
  assert.equal(a.payment,'预付')
  assert.equal(a.refund,false)
  assert.equal(a.deadline,undefined)
  assert.ok(b.km>1.1 && b.km<1.12)
  assert.deepEqual(b,{id:'feed:H1',name:'测试酒店',source:'授权源',advertiser:'测试渠道',at:quotedAt,roomId:'R1',
    planId:'P1',room:'标准房',bed:'双床',board:'双早',lat:22.71,lng:113.77,km:b.km,stars:4,rating:8.5,
    url:offer.bookingUrl,image:'',included:true,refund:true,penalty:offer.penalty,deadline:offer.freeCancellationUntil,
    payment:'到店付',eligibility:'公开价',total:560.01,nightly:280.01})
})

test('feed handles empty, incomplete, unavailable and locally filtered results',async()=>{
  const filtered = [sold,{...offer,latitude:23},{...offer,hotelId:'H3',rating:undefined},
    {...offer,hotelId:'H4',rating:7.9},{...offer,hotelId:'H5',refundable:false,freeCancellationUntil:null}]
  const r=await run(p=>({...p,offers:filtered}),{...q,score:8,refundable:true})
  assert.deepEqual(r.hotels,[])
  assert.equal(r.partial,false)
  await assert.rejects(run(p=>({...p,offers:[sold],complete:false})),/未完整/)
  await assert.rejects(run(p=>({...p,offers:[offer,offer]})),/重复/)
  await assert.rejects(run(p=>({...p,offers:[offer,{...offer,roomId:'R2',latitude:22.72}]})),/位置/)
})

test('feed rejects mismatched stays, bad timestamps and incomplete or ambiguous rate terms',async()=>{
  for(const patch of [{adults:1},{rooms:2},{checkIn:q.checkOut},{currency:'JPY'},{latitude:1},{radiusKm:3},
    {refundableOnly:true},{minRating:7},{event:'other'}]){
    await assert.rejects(run(p=>({...p,query:{...p.query,...patch}})),/协议|条件/)
  }
  for(const patch of [{quotedAt:iso(-day)},{quotedAt:iso(day)},{quotedAt:'yesterday'},{cached:undefined},
    {complete:null},{offers:Array(101).fill(offer)}]){
    await assert.rejects(run(p=>({...p,...patch})),/协议|时间/)
  }
  for(const patch of [{hotelId:''},{planId:null},{roomId:undefined},{status:'pending'},{totalFen:0},{totalFen:1.5},
    {currency:'USD'},{taxesAndFeesIncluded:false},{penalty:''},{eligibility:'members'},{payment:null},
    {bookingUrl:'javascript:alert(1)'},{bookingUrl:'http://booking.invalid'},{bookingUrl:'https://a:b@booking.invalid'},
    {refundable:false},{freeCancellationUntil:null},{freeCancellationUntil:iso(-1000)},{freeCancellationUntil:iso(50*day)}]){
    await assert.rejects(run(p=>({...p,offers:[{...offer,...patch}]})),/协议|退订/)
  }
})

test('feed refuses invalid configuration before requesting, redirects and oversized responses',async()=>{
  let called=false
  for(const patch of [{key:''},{key:'bad\nkey'},{url:'http://localhost'},{url:'https://a:b@feed.invalid'},{url:'https://feed.invalid/#test'}]){
    await assert.rejects(run(p=>{called=true;return p},q,{...config,...patch}),/凭据/)
  }
  assert.equal(called,false)
  const cap=256*1024
  for(const response of [
    Response.redirect('https://other.invalid',307),
    new Response(config.key,{status:500}),
    new Response('{}',{headers:{'Content-Type':'text/plain'}}),
    Response.json({},{headers:{'Content-Length':String(cap+1)}}),
    new Response(' '.repeat(cap+1),{headers:{'Content-Type':'application/json'}}),
    new Response('{',{headers:{'Content-Type':'application/json'}}),
  ]) await assert.rejects(run(()=>response),/^Error: 授权报价源暂未返回有效数据$/)
  await assert.rejects(run(()=>{throw new Error(config.key)}),/^Error: 授权报价源暂未返回有效数据$/)
})

test('feed aborts a stalled request without a live connection or real delay',async()=>{
  const savedTimer=globalThis.setTimeout, savedFetch=globalThis.fetch
  let wait
  try {
    globalThis.setTimeout=(callback,ms)=>{wait=ms;queueMicrotask(callback);return 0}
    globalThis.fetch=async (_url,options)=>new Promise((_,reject)=>{
      options.signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true})
    })
    await assert.rejects(fetchFeed(q,f,config),/超时/)
    assert.equal(wait,15000)
  } finally {
    globalThis.fetch=savedFetch
    globalThis.setTimeout=savedTimer
  }
})
