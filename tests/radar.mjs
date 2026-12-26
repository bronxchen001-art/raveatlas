import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseQuery,shift,today,match,nights,hit,variation} from '../lib/radar.ts'
import {fetchRates} from '../lib/obo.ts'
const q={event:'case',checkIn:shift(today(),3),checkOut:shift(today(),5),adults:2,radius:5,refundable:false}
const venue={lat:22.70,lng:113.77}
const at=new Date().toISOString()
const base={hotel_id:'x',name:'Fixture',hotel:{latitude:22.71,longitude:113.77},price:{total:{amount:481.5,currency:'CNY'}},cheapest_offer_summary:{refundable:true}}
const input={check_in:q.checkIn,check_out:q.checkOut,nights:2,currency:'CNY',occupancy:{adults:2,rooms:1,children:0},freshness:{source:'live',quoted_at:at},partial:false,results:[base]}
const invoke=async(data,query=q)=>{
 const saved=globalThis.fetch
 try{globalThis.fetch=async()=>Response.json({result:{structuredContent:data}});return await fetchRates(query,venue)}
 finally{globalThis.fetch=saved}
}
test('calendar and eligibility',()=>{
 assert.equal(nights(q),2)
 assert.equal(shift('2026-12-31',1),'2027-01-01')
 assert.throws(()=>parseQuery({...q,checkIn:today()}))
 assert.throws(()=>parseQuery({...q,checkOut:q.checkIn}))
 assert.throws(()=>parseQuery({...q,adults:0}))
 assert.throws(()=>parseQuery({...q,radius:35}))
})
test('reject different stays, currency, occupants, refunds, invalid prices and distant inventory',async()=>{
 for(const alt of [{nights:3},{check_in:today()},{occupancy:{adults:1,rooms:1,children:0}},{currency:'USD'},{freshness:{}}])await assert.rejects(()=>invoke({...input,...alt}))
 for(const alt of [{price:{total:{amount:0,currency:'CNY'}}},{hotel:{latitude:23,longitude:113.77}},{cheapest_offer_summary:{refundable:null}}])await assert.rejects(()=>invoke({...input,results:[{...base,...alt}]},{...q,refundable:true}))
})
test('lowest valid price and per hotel alerts',async()=>{
 const r=await invoke({...input,results:[base,{...base,hotel_id:'y',price:{total:{amount:250,currency:'CNY'}}},{...base,hotel_id:'bad',hotel:{latitude:null}}]})
 assert.equal(r.hotels.length,2)
 assert.equal(r.partial,true)
 assert.equal(match(r,'').nightly,125)
 assert.equal(match(r,'x').nightly,240.75)
 assert.equal(match(r,'absent'),null)
 const watch={q,current:match(r,'x'),at,target:240.75}
 assert.equal(hit(watch),true)
 assert.equal(hit({...watch,error:'failed'}),false)
 assert.equal(hit({...watch,target:240}),false)
 assert.equal(hit({...watch,at:'2020-01-01T00:00:00Z'}),false)
})
test('rating filters preserve existing watch keys and reject invalid scores',()=>{
 assert.equal(JSON.stringify(parseQuery({...q,score:0})),JSON.stringify(q))
 assert.equal(parseQuery({...q,score:8}).score,8)
 assert.throws(()=>parseQuery({...q,score:11}))
})
test('price changes use only current, successful samples for future stays',()=>{
 const history=[{at:new Date(Date.now()-3600000).toISOString(),nightly:200},{at,nightly:180}]
 const watch={q,at,current:history[1],history}
 assert.equal(variation(watch),-10)
 for (const change of [{current:null},{history:history.slice(1)},{error:'no data'},{at:history[0].at},{q:{...q,checkIn:today()}}])
  assert.equal(variation({...watch,...change}),null)
})
