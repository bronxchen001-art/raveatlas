import type { Query, Quote, Hotel } from "./radar"

const origin = "https://onebookingonline.com"
type Point = { lat: number; lng: number }
type Fields = Record<string, unknown>
const fields = (v: unknown): Fields =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Fields : {}
const label = (v: unknown) => typeof v === "string" ? v.trim() : ""
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
export const plans = new Map([
  ["room_only", "不含餐"], ["breakfast", "含早餐"], ["half_board", "含两餐"],
  ["full_board", "含三餐"], ["all_inclusive", "全包"],
])

// Keep the provider's complete signed URL, but only allow its own HTTPS pages.
export function sourceUrl(value: unknown, prefix: string, q?: Query) {
  if (typeof value !== "string") return ""
  try {
    const u = new URL(value)
    if (u.origin !== origin || u.username || u.password || !u.pathname.startsWith(prefix)) return ""
    if (q) {
      const expected = { check_in: q.checkIn, check_out: q.checkOut, adults: String(q.adults), rooms: "1", children: "0", cur: "CNY" }
      for (const [k, v] of Object.entries(expected)) {
        if (u.searchParams.getAll(k).length !== 1 || u.searchParams.get(k) !== v) return ""
      }
    }
    return value
  } catch { return "" }
}

function distance(a: Point, b: Point) {
  const rad = Math.PI / 180
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2
  return 12742.0176 * Math.asin(Math.sqrt(Math.min(1, h)))
}

function normalize(row: Fields, q: Query, venue: Point, nights: number): Hotel | null {
  const info = fields(row.hotel)
  const id = label(row.hotel_id), name = label(row.name)
  const lat = info.latitude, lng = info.longitude
  if (!id || !name || (info.hotel_id && info.hotel_id !== id)) return null
  if (!finite(lat) || !finite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  const km = distance(venue, { lat, lng })
  if (km > q.radius) return null

  const price = fields(row.price), amount = fields(price.total), total = amount.amount
  if (amount.currency !== "CNY" || (row.currency && row.currency !== "CNY") ||
    (price.nightly && fields(price.nightly).currency !== "CNY") || !finite(total) || total <= 0) return null
  const offer = fields(row.cheapest_offer_summary)
  // Availability of some refundable rooms does not guarantee the quoted room is refundable.
  const refund = typeof offer.refundable === "boolean" ? offer.refundable : null
  if ((q.refundable && refund !== true) || offer.on_request === true) return null
  const extras = Array.isArray(price.extra_charges) && price.extra_charges.length > 0
  const fees = [price.taxes_included, price.fees_included]
  const included = extras || fees.includes(false) ? false : fees.every(x => x === true) ? true : null
  const stars = row.star_rating ?? row.stars
  const room = label(offer.room)
  const board = label(offer.board ?? row.board)
  return {
    id, name, km, total, lat, lng, source:'OBO', rating:finite(row.guest_rating)&&row.guest_rating>0&&row.guest_rating<=10?row.guest_rating:undefined, nightly: Math.round(total * 100 / nights) / 100,
    stars: finite(stars) && stars >= 0 && stars <= 5 ? stars : 0,
    image: sourceUrl(row.photo_url ?? info.hero_image, "/media/"),
    url: sourceUrl(row.booking_url, "/hotel/", q),
    refund: refund === false ? false : null, included,
    room: /^(Live room options available on the hotel page|unknown|See room types)$/i.test(room) ? "" : room,
    board: plans.get(label(offer.meal_plan)) ?? (/^(See room types|unknown)$/i.test(board) ? "" : board),
  }
}

export async function oboRequest(name: "search_hotels" | "get_hotel_offers" | "get_offer_policies", args: Fields): Promise<Fields> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 23000)
  let response: Response, body: unknown
  try {
    response = await fetch(origin + "/mcp", {
      method: "POST", signal: controller.signal, redirect: "manual",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name, arguments: args },
      }),
    })
    if (response.ok) body = await response.json()
  } catch {
    throw Error(controller.signal.aborted ? "房价查询超时，请稍后重试" : "暂时无法读取酒店报价，请稍后重试")
  } finally {
    clearTimeout(timer)
  }
  if (response.status === 429) {
    const seconds = Number(response.headers.get("Retry-After"))
    throw Error(seconds > 0 ? "查询过于频繁，请在 " + seconds + " 秒后重试" : "查询过于频繁，请稍后重试")
  }
  if (!response.ok) throw Error("酒店报价服务暂不可用，请稍后重试")
  const rpc = fields(body), result = fields(rpc.result)
  if (rpc.error || result.isError) {
    const error = JSON.stringify(rpc)
    if (error.includes("OFFER_EXPIRED")) throw Error("房型报价已过期，请重新查看房型")
    if (error.includes("RATE_LIMITED")) throw Error("查询过于频繁，请稍后重试")
    throw Error("酒店平台未能完成查询，请检查日期或稍后再试")
  }
  if (result.structuredContent) return fields(result.structuredContent)
  if (Array.isArray(result.content)) {
    try { return fields(JSON.parse(label(fields(result.content[0]).text))) } catch { /* invalid response */ }
  }
  throw Error("酒店平台未返回有效报价")
}

export async function fetchRates(q: Query, venue: Point): Promise<Quote> {
  const data = await oboRequest("search_hotels", {
    latitude: venue.lat, longitude: venue.lng, max_distance_km: q.radius,
    check_in: q.checkIn, check_out: q.checkOut, adults: q.adults, children: 0, rooms: 1,
    currency: "CNY", sort: "distance", limit: 30, refundable_only: q.refundable,
  })
  if (data.status === "inventory_unavailable") {
    throw Object.assign(Error("此地房价暂仅支持在酒店平台查看"), { link: sourceUrl(data.handover_url, "/search", q) })
  }
  const nights = (Date.parse(q.checkOut) - Date.parse(q.checkIn)) / 86400000
  const occupancy = fields(data.occupancy)
  const datesOk = (x: Fields) => x.check_in === q.checkIn && x.check_out === q.checkOut && x.nights === nights
  if (!Number.isInteger(nights) || nights < 1 || nights > 30 || !datesOk(data) ||
    (data.stay && !datesOk(fields(data.stay))) || occupancy.rooms !== 1 || occupancy.adults !== q.adults ||
    occupancy.children !== 0 || data.currency !== "CNY") throw Error("报价与入住日期、人数或币种不符，请重试")
  const freshness = fields(data.freshness), at = label(freshness.quoted_at)
  if (!Number.isFinite(Date.parse(at)) || Date.now() - Date.parse(at) >= 1800000 ||
      Date.parse(at) > Date.now() + 60000 || !["live", "cache"].includes(label(freshness.source))) {
    throw Error("无法核实酒店报价的更新时间，请稍后重试")
  }
  if (!Array.isArray(data.results) || typeof data.partial !== "boolean") throw Error("酒店平台未返回有效报价")

  const hotels = new Map<string, Hotel>()
  let partial = data.partial || data.truncated === true || data.next_offset != null || (finite(data.total) && data.total > data.results.length)
  for (const value of data.results) {
    const hotel = normalize(fields(value), q, venue, nights)
    if (!hotel) { partial = true; continue }
    const prev = hotels.get(hotel.id)
    if (!prev || hotel.total < prev.total) hotels.set(hotel.id, hotel)
  }
  if (!hotels.size && (partial || data.total !== 0)) throw Error("暂未取得可核实的房价，请稍后重试")
  return {
    at, partial, cached: freshness.source === "cache",
    hotels: Array.from(hotels.values()).sort((a,b) => a.km - b.km || a.total - b.total).slice(0, 30),
    link: sourceUrl(data.all_results_url, "/search", q),
  }
}
