import { test } from "node:test"
import assert from "node:assert/strict"
import { fetchTrivago, combineQuotes } from "../lib/pilot.ts"

const q = { checkIn: "2027-04-10", checkOut: "2027-04-14", adults: 2, radius: 5, refundable: false }
const venue = { lat: 13.7514, lng: 100.571 }
const at = "2026-12-26T17:32:05.000Z"
const deal = {
  currency: "CNY", advertiser: "Example", price_per_stay: "¥2,155", price_per_night: "¥539",
  deal_url: "https://www.trivago.hk/zh-Hans-CN/lm/fixture?currencyCode=CNY&search=100-22%3Bdr-20270410-20270414%3Bdrs-40%3Brc-1-2&cds=test%2Bvalue",
  price_attributes: [{id: "roomOnly"}, {id: "nonRefundable"}],
}
const free = {
  ...deal, advertiser: "Example B", price_per_stay: "¥2,320", price_per_night: "¥580",
  price_attributes: [{id: "freeCancellation"}, {id:"breakfastIncluded"}],
}
const hotel = {
  accommodation_id: "100-22", accommodation_name: "Fixture", arrival: q.checkIn, departure: q.checkOut,
  review_rating: "8.6", hotel_rating: 4, latitude: 13.748, longitude: 100.570, deals: [free, deal],
}

async function quote(data, query=q, stream=false) {
  const saved=globalThis.fetch
  let request
  try {
    globalThis.fetch=async (_, init)=>{
      request=JSON.parse(init.body).params.arguments
      const json=JSON.stringify({ result: {structuredContent:{accommodations:data}}})
      return new Response(stream ? "event: message\ndata: "+json+"\n\n" : json, {headers:{Date:new Date(at).toUTCString()}})
    }
    const result=await fetchTrivago(query,venue)
    assert.equal(request.adults, query.adults)
    assert.equal(request.rooms, 1)
    assert.equal(request.currency, "CNY")
    assert.equal(request.filters?.freeCancellation === true,query.refundable)
    return result
  } finally {globalThis.fetch=saved}
}

test("trivago keeps amount, date and terms from the same validated deal", async()=>{
  const best = (await quote([hotel,hotel])).hotels
  assert.equal(best.length,1)
  assert.equal(best[0].id,"trivago:100-22")
  assert.equal(best[0].url,deal.deal_url)
  assert.equal(best[0].at,at)
  assert.equal(best[0].rating,8.6)
  assert.equal(best[0].included,null)
  assert.equal(best[0].refund,false)
  assert.equal(best[0].nightly,538.75)
  assert.equal(best[0].advertiser,deal.advertiser)
  assert.deepEqual(best[0].offers.map(d=>[d.advertiser,d.total,d.refund,d.included]),[
    ["Example",2155,false,null],["Example B",2320,true,null],
  ])
  const flex = (await quote([hotel],{...q,refundable:true},true)).hotels[0]
  assert.equal(flex.refund,true)
  assert.equal(flex.total,2320)
  assert.equal(flex.advertiser,free.advertiser)
  assert.equal(flex.offers.length,1)
})

test("trivago drops bad data without turning failures into zero prices", async()=>{
  for (const patch of [
    {currency:"USD"}, {price_per_stay:"¥0"}, {price_per_stay:"¥1,000"}, {price_per_night:"$539"},
    {deal_url:deal.deal_url.replace("1-2","2-2")}, {deal_url:deal.deal_url.replace("20270410","20270408")},
    {deal_url:deal.deal_url.replace(".hk/",".hk.example/")}, {deal_url:deal.deal_url.replace("100-22","100-23")},
  ]) await assert.rejects(()=>quote([{...hotel,deals:[{...deal,...patch}]}]))
  await assert.rejects(()=>quote([hotel],{...q,adults:3}))
  await assert.rejects(()=>quote([{...hotel,latitude:null}]))
  await assert.rejects(()=>quote([{...hotel,departure:"2027-04-15"}]))
  assert.equal((await quote([{...hotel,latitude:12}])).hotels.length,0)
})

test("same name on two providers keeps both source IDs, timestamps, prices and links", async()=>{
  const first=await quote([hotel])
  const earlier=new Date(Date.parse(at)-3600000).toISOString()
  const second={...first,cached:true,partial:true,at:earlier,link:"https://onebookingonline.com/search",hotels:[
    {...first.hotels[0],id:"abc",at:earlier,total:2400,nightly:600,url:"https://onebookingonline.com/hotel/fixture"},
  ]}
  const both=combineQuotes(second,first)
  assert.equal(both.hotels.length,2)
  assert.equal(both.partial,true)
  assert.equal(both.cached,true)
  assert.equal(both.at,earlier)
  assert.equal(both.link,second.link)
  assert.equal(both.hotels.find(h=>h.source==="trivago").at,at)
  assert.equal(both.hotels.find(h=>h.source==="OBO").total,2400)
})

test("Worker-compatible redirect mode rejects a redirect without forwarding the search", async()=>{
  const saved=globalThis.fetch
  let redirect
  try {
    globalThis.fetch=async (_,init)=>{
      redirect=init.redirect
      return Response.redirect("https://example.org/",307)
    }
    await assert.rejects(()=>fetchTrivago(q,venue))
    assert.equal(redirect,"manual")
  } finally {globalThis.fetch=saved}
})
