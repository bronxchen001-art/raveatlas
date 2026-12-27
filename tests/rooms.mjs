import test from "node:test"
import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import { buildSync } from "esbuild"
import { shift, today } from "../lib/radar.ts"

// Bundle the extensionless app imports in memory. Only deterministic, synthetic
// data is used here, never live hotel or offer identifiers.
const path=fileURLToPath(new URL("../lib/rooms.ts",import.meta.url))
const code=buildSync({entryPoints:[path],write:false,bundle:true,platform:"node",format:"esm"}).outputFiles[0].text
const {rooms}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"))
const q={event:"example",checkIn:shift(today(),10),checkOut:shift(today(),12),radius:3,adults:2,refundable:false}
const hotelId="example", offerId="a".repeat(24)
const occupancy={adults:2,children:0,rooms:1}
const fresh={quoted_at:new Date().toISOString()}
const future=new Date(Date.now()+600000).toISOString()
const booking="https://onebookingonline.com/hotel/example?adults=2&rooms=1&children=0&cur=CNY&check_in="+q.checkIn+"&check_out="+q.checkOut+"&pick=fixture%2Bvalue"
const stay={hotel:{hotel_id:hotelId},check_in:q.checkIn,check_out:q.checkOut,nights:2,currency:"CNY"}
const offer={
  offer_id:offerId,hotel_id:hotelId,room:"Twin",board:"Room Only",meal_plan:"room_only",currency:"CNY",
  occupancy,booking_url:booking,refundable:true,price:{
    total:{currency:"CNY",amount:432},nightly:{currency:"CNY",amount:216},
    taxes_included:null,fees_included:false,extra_charges:[
      {name:"Local tax",amount:{currency:"THB",amount:20},payable_at:"property"},
    ],
  },
  payment:{timing:"reserve_now_pay_later",charge_at:q.checkIn},
  cancellation:{kind:"free",deadline:q.checkIn},
}
const list={...stay,occupancy,freshness:fresh,offers:[offer],offer_expires_at:future}
const check={...stay,...offer,occupancy:undefined,confirmed_price:{total_price:432,currency:"CNY"},
  price_changed_since_search:true,free_cancellation:true,
  penalties:[{from:q.checkIn,kind:"nights",fee_nights:1,fee_money:{currency:"CNY",amount:216}}],
  restrictions:["Passport required"],
}

async function invoke(body, input={}, expected="get_hotel_offers") {
  const original=globalThis.fetch
  let sent
  try {
    globalThis.fetch=async (_,init)=>{
      sent=JSON.parse(init.body).params
      return Response.json({result:{structuredContent:body}})
    }
    const result=await rooms({q,hotelId,...input})
    assert.equal(sent.name,expected)
    assert.equal(sent.arguments.currency,"CNY")
    if(input.offerId) assert.deepEqual(sent.arguments,{offer_id:offerId,currency:"CNY"})
    else assert.equal(sent.arguments.hotel_id,hotelId)
    return result
  } finally {globalThis.fetch=original}
}

test("show terms and the correct booking URL without promising cancellation before verification",async()=>{
  const result=await invoke(list)
  const o=result.offers[0]
  assert.equal(o.policy,null)
  assert.equal(o.url,booking)
  assert.equal(o.taxes,null)
  assert.equal(o.fees,false)
  assert.equal(o.extras[0],"Local tax · THB 20 · 到店付")
  assert.equal(o.payment,"先订后付")
  assert.equal(o.board,"不含餐")
  assert.equal(result.expires,Date.parse(future))
})

test("only the selected verified offer carries its actual deadline, breakdown and conditions",async()=>{
  const result=await invoke(check,{offerId},"get_offer_policies")
  const p=result.offers[0].policy
  assert.equal(p.changed,true)
  assert.equal(p.cancellation,"可免费取消")
  assert.equal(p.deadline,q.checkIn)
  assert.equal(p.penalties[0].cost,"1 晚房费 · CNY 216")
  assert.deepEqual(p.restrictions,check.restrictions)
  const noDeadline=await invoke({...check,cancellation:{kind:"free"}},{offerId},"get_offer_policies")
  assert.doesNotMatch(noDeadline.offers[0].policy.cancellation,/免费取消/)
})

test("mismatched stay, occupancy, URL, room, currency and expired quotes are rejected",async()=>{
  for(const delta of [{hotel:{hotel_id:"other"}},{check_in:q.checkOut},{nights:1},{currency:"USD"},
    {occupancy:{...occupancy,adults:1}},{offer_expires_at:"2000-01-01T00:00:00Z"},
    {freshness:{quoted_at:new Date(Date.now()-1801000).toISOString()}}]){
    await assert.rejects(()=>invoke({...list,...delta}))
  }
  for(const delta of [{offer_id:null},{booking_url:booking.replace("adults=2","adults=1")},
    {booking_url:booking.replace(".com/",".com.example/")},{booking_url:booking+"&rooms=2"},
    {price:{...offer.price,total:{currency:"USD",amount:432}}},{hotel_id:"other"}]){
    await assert.rejects(()=>invoke({...list,offers:[{...offer,...delta}]}))
  }
  for(const delta of [{offer_id:"b".repeat(24)},{confirmed_price:{currency:"CNY",total_price:322}},
    {booking_url:booking.replace("rooms=1","rooms=2")}]){
    await assert.rejects(()=>invoke({...check,...delta},{offerId},"get_offer_policies"))
  }
})

test("reject invalid IDs before reaching provider and never echo provider errors",async()=>{
  let count=0
  const original=globalThis.fetch
  try {
    globalThis.fetch=async()=>{
      count++
      return Response.json({result:{isError:true,content:[{text:"OFFER_EXPIRED private-details"}]}})
    }
    await assert.rejects(()=>rooms({q,hotelId:"trivago:123"}),/酒店标识/)
    await assert.rejects(()=>rooms({q,hotelId,offerId:"invalid"}),/房型标识/)
    assert.equal(count,0)
    await assert.rejects(()=>rooms({q,hotelId,offerId}),{message:"房型报价已过期，请重新查看房型"})
    assert.equal(count,1)
  } finally {globalThis.fetch=original}
})
