import { oboRequest, plans, sourceUrl } from "./obo"
import { nights, parseQuery, shift, today, type Query } from "./radar"

type Fields = Record<string, unknown>
const record = (value: unknown): Fields =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Fields : {}
const text = (value: unknown) => typeof value === "string" ? value.trim() : ""
const number = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)
const flag = (value: unknown) => typeof value === "boolean" ? value : null
const timestamp = (value: unknown) => Date.parse(text(value))
const offerPattern = /^[a-fA-F0-9]{24}$/
const maxAge = 30 * 60 * 1000

function charge(value: unknown) {
  const { amount, currency } = record(value)
  return number(amount) && amount >= 0 && /^[A-Z]{3}$/.test(text(currency))
    ? text(currency) + " " + amount.toLocaleString("zh-CN", { maximumFractionDigits: 4 }) : ""
}

function penalty(value: unknown) {
  const p = record(value)
  const cost = charge(p.fee_money) || charge({ amount: p.fee, currency: p.fee_currency })
  const rule = p.kind === "percent" && number(p.fee_percent) ? p.fee_percent+"%" :
    p.kind === "nights" && number(p.fee_nights) ? p.fee_nights+" 晚房费" : ""
  return {
    from: text(p.from), to: text(p.to),
    cost: [rule, cost].filter(Boolean).join(" · ") || "以预订页列明的费用为准",
  }
}

function policy(row: Fields) {
  const terms = record(row.cancellation)
  const deadline = text(terms.deadline) || text(row.free_cancellation_until) || text(row.cancellation_deadline)
  const penalties = Array.isArray(row.penalties) ? row.penalties : terms.penalties
  const free = row.free_cancellation === true && terms.kind === "free" && terms.refundable !== false
  return {
    changed: row.price_changed_since_search === true,
    cancellation: free && deadline ? "可免费取消" :
      terms.kind === "non_refundable" ? "不可退款" :
      terms.kind === "partial" ? "部分退款" : "请在预订页核对退订条件",
    deadline, label: text(terms.label),
    penalties: Array.isArray(penalties) ? penalties.map(penalty) : [],
    restrictions: Array.isArray(row.restrictions) ? row.restrictions.map(text).filter(Boolean) : [],
  }
}

function occupancy(value: unknown, q: Query) {
  const p = record(value)
  return p.adults === q.adults && p.rooms === 1 && p.children === 0
}

function parseOffer(row: Fields, hotelId: string, q: Query, checked: boolean, issued: number) {
  const id = text(row.offer_id)
  const url = sourceUrl(row.booking_url, "/hotel/", q)
  // Policies do not carry occupancy separately. The original provider URL
  // must bind this offer to the requested dates, currency and exact party.
  if (!offerPattern.test(id) || !url || row.currency !== "CNY") return null
  if (!checked && (row.hotel_id !== hotelId || !occupancy(row.occupancy, q))) return null
  if (row.occupancy && !occupancy(row.occupancy, q)) return null
  if (!checked && q.refundable && row.refundable !== true) return null
  const price = record(row.price), total = record(price.total), nightly = record(price.nightly)
  if (total.currency !== "CNY" || !number(total.amount) || total.amount <= 0 ||
      nightly.currency !== "CNY" || !number(nightly.amount) || nightly.amount <= 0) return null
  if (checked) {
    const confirmed = record(row.confirmed_price)
    if (confirmed.currency !== "CNY" || confirmed.total_price !== total.amount) return null
  }
  const room = text(row.room) || text(row.room_name)
  if (!room) return null
  const payment = record(row.payment)
  const availability = record(row.availability)
  const instant = text(record(row.freshness).quoted_at)
  const at = instant ? Date.parse(instant) : issued
  if (!number(at) || at > Date.now()+60000) return null
  const expires = Math.min(at + maxAge, issued + maxAge,
    row.deep_link_expires_at ? timestamp(row.deep_link_expires_at) : Infinity)
  if (!number(expires) || expires <= Date.now()) return null
  const extras = Array.isArray(price.extra_charges) ? price.extra_charges.map(value => {
    const item = record(value)
    return [text(item.name) || "其他费用", charge(item.amount), item.payable_at === "property" ? "到店付" : ""].filter(Boolean).join(" · ")
  }) : []
  return {
    id, room, url, at, expires, beds: text(row.bed_configuration),
    board: plans.get(text(row.meal_plan)) || text(row.board) || "餐食待核实",
    total: total.amount, nightly: nightly.amount,
    taxes: flag(price.taxes_included), fees: flag(price.fees_included),
    extras, inclusions: text(price.inclusions_note),
    payment: payment.timing === "pay_now" ? "预订时付款" :
      payment.timing === "reserve_now_pay_later" ? "先订后付" : "付款时间待确认",
    chargeAt: text(payment.charge_at), paymentNote: text(payment.note),
    request: availability.status === "on_request" || row.on_request === true,
    policy: checked ? policy(row) : null,
  }
}

export type RoomOption = NonNullable<ReturnType<typeof parseOffer>>
export type RoomResult = { offers: RoomOption[], expires: number, partial: boolean }
type RoomQuery = { q: Query, hotelId: string, offerId?: string }

// No cache or persistent storage. A check is always a new user-initiated call.
export async function rooms(input: RoomQuery): Promise<RoomResult> {
  const { hotelId, offerId } = input
  const q = parseQuery(input.q)
  if (q.checkIn > shift(today(),365)) throw Error("仅支持查询未来 365 天内的房型")
  if (typeof hotelId !== "string" || !/^[A-Za-z0-9_-]{1,255}={0,2}$/.test(hotelId)) throw Error("酒店标识无效，请重新查询")
  if (offerId !== undefined && (typeof offerId !== "string" || !offerPattern.test(offerId))) throw Error("房型标识无效，请重新查看房型")
  const started = Date.now()
  const data = offerId
    ? await oboRequest("get_offer_policies", { offer_id: offerId, currency:"CNY" })
    : await oboRequest("get_hotel_offers", {
        hotel_id: hotelId, check_in: q.checkIn, check_out: q.checkOut, adults: q.adults,
        rooms: 1, children: 0, currency: "CNY", refundable_only: q.refundable,
      })
  if (data.status === "inventory_unavailable" || data.live_prices === "no_answer") throw Error("平台暂未返回房型，请前往酒店页核实")
  if (record(data.hotel).hotel_id !== hotelId || data.check_in !== q.checkIn || data.check_out !== q.checkOut ||
      data.nights !== nights(q) || data.currency !== "CNY") throw Error("房型与酒店、日期或币种不符，请重新查询")
  if (offerId) {
    const verified = parseOffer(data,hotelId,q,true,started)
    if (!verified || verified.id !== offerId) throw Error("报价未通过核验，请重新查看房型")
    return { offers:[verified], expires:verified.expires, partial:false }
  }
  if (!occupancy(data.occupancy,q) || !Array.isArray(data.offers)) throw Error("平台未返回符合入住条件的房型")
  const issued = timestamp(record(data.freshness).quoted_at)
  if (!number(issued) || issued > Date.now()+60000) throw Error("无法核实房型报价时间，请稍后重试")
  const offers = data.offers.map(row=>parseOffer(record(row),hotelId,q,false,issued))
    .filter((o):o is RoomOption=>o!==null).sort((a,b)=>a.total-b.total)
  const expires = Math.min(started+maxAge,issued+maxAge,...offers.map(o=>o.expires),
    data.offer_expires_at ? timestamp(data.offer_expires_at) : Infinity)
  if (!number(expires) || expires<=Date.now()) throw Error("房型报价已过期，请重新查看房型")
  if (!offers.length) throw Error("暂未取得可核验的房型，请前往酒店页查看")
  return {
    offers, expires,
    partial: data.partial === true || data.truncated === true || offers.length<data.offers.length ||
      Number(record(data.summary).options_total)>offers.length,
  }
}
