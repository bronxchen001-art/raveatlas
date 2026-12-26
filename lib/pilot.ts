import type { Festival, Hotel, Query, Quote } from "./radar"

// https://mcp.trivago.com/docs — the coordinate search returns a selection of
// properties, each with several independently bookable, supplier-specific deals.
type Fields = Record<string, unknown>
const fields = (v: unknown): Fields =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Fields : {}
const text = (v: unknown) => typeof v === "string" ? v.trim() : ""
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

function distance(venue: Festival, lat: number, lng: number) {
  const rad = Math.PI / 180
  const h = Math.sin((lat - venue.lat) * rad / 2) ** 2 +
    Math.cos(venue.lat * rad) * Math.cos(lat * rad) * Math.sin((lng - venue.lng) * rad / 2) ** 2
  return 12742.0176 * Math.asin(Math.sqrt(Math.min(1, h)))
}

function money(value: unknown) {
  const price = text(value)
  if (!/^[¥￥]\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(price)) return NaN
  const amount = Number(price.slice(1).replace(/,/g, ""))
  return Number.isFinite(amount) && amount > 0 ? amount : NaN
}

function imageUrl(value: unknown) {
  if (typeof value !== "string") return ""
  try {
    const u = new URL(value)
    if (u.origin === "https://imgcy.trivago.com" && !u.username && !u.password) return value
  } catch { /* optional image */ }
  return ""
}

function verifiedDeal(value: unknown, id: string, q: Query) {
  if (typeof value !== "string" || /[\u0000-\u001F]/.test(value)) return ""
  try {
    const u = new URL(value)
    if (!["https://www.trivago.hk", "https://www.trivago.com"].includes(u.origin) ||
        u.username || u.password || !/^\/[a-zA-Z-]+\/lm\//.test(u.pathname)) return ""
    const p = u.searchParams
    if (p.getAll("currencyCode").length !== 1 || p.get("currencyCode") !== "CNY" || p.getAll("search").length !== 1) return ""
    const tokens = p.get("search")!.split(";")
    // China-market deeplinks identify dates and room occupancy in the search token.
    const dates = "dr-" + q.checkIn.replaceAll("-", "") + "-" + q.checkOut.replaceAll("-", "")
    if (tokens[0] !== id || tokens.filter(s => s.startsWith("dr-")).join() !== dates ||
        tokens.filter(s => s.startsWith("rc-")).join() !== "rc-1-" + q.adults) return ""
    return value
  } catch { return "" }
}

function offer(raw: unknown, id: string, q: Query, nights: number) {
  const deal = fields(raw)
  const url = verifiedDeal(deal.deal_url, id, q)
  const advertiser = text(deal.advertiser)
  const total = money(deal.price_per_stay)
  const perNight = money(deal.price_per_night)
  // Both amounts are rounded for display. The stay total is authoritative.
  if (deal.currency !== "CNY" || !url || !advertiser || !finite(total) || !finite(perNight) ||
      Math.abs(total / nights - perNight) > 0.5 + 0.5 / nights) return null
  const attrs = new Set(Array.isArray(deal.price_attributes) ? deal.price_attributes.map(a => fields(a).id) : [])
  if (attrs.has("freeCancellation") && attrs.has("nonRefundable")) return null
  const refund = attrs.has("freeCancellation") ? true : attrs.has("nonRefundable") ? false : null
  if (q.refundable && refund !== true) return null
  const board = attrs.has("breakfastIncluded") ? "含早餐" : attrs.has("roomOnly") ? "不含早餐" : ""
  return { advertiser, url, total, nightly: Math.round(total * 100 / nights) / 100, refund, board }
}

function parseResponse(raw: string) {
  // Streamable HTTP supports ordinary JSON and single-message SSE responses.
  const data = raw.trim().startsWith("{") ? raw : raw.split(/\r?\n/)
    .filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n")
  const rpc = fields(JSON.parse(data))
  const result = fields(rpc.result)
  const rows = fields(result.structuredContent).accommodations
  if (rpc.error || result.isError || !Array.isArray(rows)) throw Error("trivago 暂无可核实的报价")
  return rows as unknown[]
}

export async function fetchTrivago(q: Query, venue: Festival): Promise<Quote> {
  const nights = (Date.parse(q.checkOut) - Date.parse(q.checkIn)) / 86400000
  if (!Number.isInteger(nights) || nights < 1 || nights > 30 || !Number.isInteger(q.adults) ||
      q.adults < 1 || !finite(q.radius) || q.radius <= 0 || !finite(venue.lat) || !finite(venue.lng)) {
    throw Error("请检查入住日期、人数和会场位置")
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  let rows: unknown[], at: string, cached: boolean
  try {
    const response = await fetch("https://mcp.trivago.com/mcp", {
      // Workers accepts only manual/follow. Reject 3xx via response.ok below.
      method: "POST", signal: controller.signal, redirect: "manual",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "trivago-accommodation-radius-search", arguments: {
          latitude: venue.lat, longitude: venue.lng, arrival: q.checkIn, departure: q.checkOut,
          adults: q.adults, children: 0, rooms: 1, country: "CN", currency: "CNY", language: "ZH_HANS_CN",
          ...(q.refundable ? { filters: { freeCancellation: true } } : {}),
        } },
      }),
    })
    if (!response.ok) throw Error()
    rows = parseResponse(await response.text())
    // This feed timestamps the response, not each individual supplier offer.
    const time = Date.parse(response.headers.get("date") || "")
    const age = Number(response.headers.get("age"))
    cached = finite(age) && age > 0
    at = new Date(Math.min(finite(time) ? time : Date.now(), Date.now() - (cached ? age * 1000 : 0))).toISOString()
  } catch {
    throw Error(controller.signal.aborted ? "trivago 查询超时" : "trivago 暂时无法提供有效报价")
  } finally { clearTimeout(timer) }

  const hotels = new Map<string, Hotel>()
  let partial = false
  for (const value of rows) {
    const item = fields(value)
    const key = text(item.accommodation_id), name = text(item.accommodation_name)
    const lat = item.latitude, lng = item.longitude
    if (!/^\d+-\d+$/.test(key) || !name || item.arrival !== q.checkIn || item.departure !== q.checkOut ||
        !finite(lat) || !finite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || !Array.isArray(item.deals)) {
      partial = true
      continue
    }
    const km = distance(venue, lat, lng)
    if (km > q.radius) continue
    const id = "trivago:" + key
    const stars = item.hotel_rating, rating = Number(item.review_rating)
    const deals = item.deals.map(d => offer(d, key, q, nights)).filter(d => d !== null)
    if (!deals.length) { partial = true; continue }
    // Keep each advertiser's terms and link alongside that exact offer. Different
    // offers for the same property need not cover the same room or meal plan.
    const best = deals.sort((a,b) => a.total - b.total)[0]
    const previous = hotels.get(id)
    if (previous && (previous.lat !== lat || previous.lng !== lng || previous.name !== name)) {
      partial = true
      continue
    }
    const offers = previous?.offers ?? []
    for (const { advertiser, total, url, refund } of deals) {
      if (!offers.some(d => d.url === url && d.total === total && d.advertiser === advertiser && d.refund === refund)) {
        offers.push({ advertiser, total, url, refund, included: null })
      }
    }
    offers.sort((a,b) => a.total - b.total)
    if (!previous || previous.total > best.total) {
      hotels.set(id, {
        id, name, lat, lng, km, at, source: "trivago", ...best, offers,
        stars: finite(stars) && stars >= 0 && stars <= 5 ? stars : 0,
        ...(rating > 0 && rating <= 10 ? { rating } : {}),
        image: imageUrl(item.main_image), room: "", included: null,
      })
    }
  }
  if (!hotels.size && partial) throw Error("trivago 暂无符合条件的可核实报价")
  return { at, cached, partial, hotels: [...hotels.values()].sort((a,b) => a.km - b.km), link: "" }
}

export function combineQuotes(obo: Quote, other: Quote): Quote {
  // No reliable cross-provider identity key. Preserve every source's IDs, terms,
  // signed links, and retrieval time, including when property names coincide.
  const hotels = [
    ...obo.hotels.map(h => ({ ...h, source: "OBO" as const, at: h.at || obo.at })),
    ...other.hotels.map(h => ({ ...h, source: "trivago" as const, at: h.at || other.at })),
  ].sort((a,b) => a.km - b.km || a.total - b.total)
  return {
    at: Date.parse(obo.at) <= Date.parse(other.at) ? obo.at : other.at,
    partial: obo.partial || other.partial, cached: obo.cached || other.cached,
    hotels, link: obo.link || other.link,
  }
}
