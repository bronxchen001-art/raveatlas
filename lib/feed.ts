import { z } from "zod"
import type { Festival, Hotel, Query, Quote } from "./radar"

// A feed response represents one atomic, supplier-timestamped snapshot. Only
// whitelisted fields below may pass through to the persisted hotel records.
const MAX_BYTES = 256 * 1024
const MAX_AGE = 12 * 60 * 60 * 1000
const TIMEOUT = 15_000
const code = z.string().regex(/^[A-Za-z0-9._-]{1,80}$/)
const label = z.string().trim().min(1).max(160).refine(s => !/[\x00-\x1f\x7f]/.test(s))
const timestamp = z.string().datetime({ offset: true }).refine(s => Number.isFinite(Date.parse(s)))
const latitude = z.number().finite().min(-90).max(90)
const longitude = z.number().finite().min(-180).max(180)
const date = z.string().date()
const querySchema = z.object({
  version: z.literal(1), event: code,
  checkIn: date, checkOut: date, adults: z.number().int().min(1).max(4),
  rooms: z.literal(1), children: z.literal(0), currency: z.literal("CNY"),
  latitude, longitude, radiusKm: z.number().positive().max(20),
  refundableOnly: z.boolean(), minRating: z.number().min(0).max(10),
})
const identity = z.object({ hotelId: code, roomId: code, planId: code })
const rate = identity.extend({
  status: z.literal("available"),
  name: label, room: label, bed: label, board: label, advertiser: label,
  latitude, longitude, rating: z.number().positive().max(10).optional(),
  stars: z.number().int().min(1).max(5).optional(),
  currency: z.literal("CNY"), taxesAndFeesIncluded: z.literal(true),
  totalFen: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  refundable: z.boolean(), freeCancellationUntil: timestamp.nullable(), penalty: label,
  payment: z.enum(["prepay", "at_property"]), eligibility: z.literal("public"),
  bookingUrl: z.string().max(2048).refine(s => https(s) !== null),
})
const snapshot = z.object({
  query: querySchema.strict(), quotedAt: timestamp, complete: z.boolean(), cached: z.boolean(),
  offers: z.array(z.discriminatedUnion("status", [
    rate, identity.extend({status: z.literal("sold_out")}),
  ])).max(100),
})

function https(raw: string) {
  if (!/^https:\/\//i.test(raw) || /[\s\\\x00-\x1f\x7f]/.test(raw)) return null
  try {
    const u = new URL(raw)
    return u.protocol === "https:" && u.hostname && !u.username && !u.password ? u : null
  } catch { return null }
}

function distance(f: Festival, lat: number, lng: number) {
  const r = Math.PI / 180
  const a = Math.sin((lat - f.lat) * r / 2) ** 2 +
    Math.cos(f.lat * r) * Math.cos(lat * r) * Math.sin((lng - f.lng) * r / 2) ** 2
  return 12742.0176 * Math.asin(Math.sqrt(Math.min(1, a)))
}

// Bound the decoded stream as well as the declared length, including chunked
// or compressed responses. Do not return the provider's body on any error.
async function read(response: Response): Promise<unknown> {
  if (response.status !== 200 || response.redirected || !response.body ||
      response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json" ||
      Number(response.headers.get("content-length")) > MAX_BYTES) {
    await response.body?.cancel()
    throw Error()
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder("utf-8", {fatal:true})
  let size = 0, body = ""
  try {
    for (;;) {
      const {value, done} = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BYTES) throw Error()
      body += decoder.decode(value, {stream:true})
    }
    return JSON.parse(body + decoder.decode())
  } catch {
    await reader.cancel()
    throw Error()
  } finally { reader.releaseLock() }
}

export async function fetchFeed(q: Query, f: Festival, config: {url: string, key: string}): Promise<Quote> {
  const endpoint = https(config.url)
  if (!endpoint || config.url.includes("#") || config.url.length > 2048 ||
      typeof config.key !== "string" || !/^[A-Za-z0-9._~+\/-]{1,2048}={0,2}$/.test(config.key)) {
    throw Error("请检查授权报价源的地址和凭据")
  }
  const input = querySchema.safeParse({
    version: 1, event: q.event, checkIn: q.checkIn, checkOut: q.checkOut,
    adults: q.adults, rooms: 1, children: 0, currency: "CNY",
    latitude: f.lat, longitude: f.lng, radiusKm: q.radius,
    refundableOnly: q.refundable, minRating: q.score ?? 0,
  })
  const nights = (Date.parse(q.checkOut) - Date.parse(q.checkIn)) / 86400000
  if (!input.success || f.id !== q.event || !(nights >= 1 && nights <= 30)) {
    throw Error("请检查授权报价的入住条件和场地")
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT)
  let body: unknown
  try {
    const response = await fetch(endpoint.href, {
      method: "POST", redirect: "manual", signal: controller.signal,
      headers: { Authorization: "Bearer " + config.key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(input.data),
    })
    body = await read(response)
  } catch {
    throw Error(controller.signal.aborted ? "授权报价源请求超时" : "授权报价源暂未返回有效数据")
  } finally { clearTimeout(timer) }

  const parsed = snapshot.safeParse(body)
  if (!parsed.success) throw Error("授权报价源数据不符合协议")
  const {query, quotedAt, complete, cached, offers} = parsed.data
  if (Object.keys(query).some(k => query[k as keyof typeof query] !== input.data[k as keyof typeof query])) {
    throw Error("授权报价与本次查询条件不一致")
  }
  const now = Date.now(), time = Date.parse(quotedAt)
  if (time > now || now - time >= MAX_AGE) throw Error("授权报价时间异常或已过期")
  const at = new Date(time).toISOString()
  const hotels: Hotel[] = []
  const seen = new Set<string>()
  const properties = new Map<string, string>()
  for (const o of offers) {
    const key = [o.hotelId, o.roomId, o.planId].join(":")
    if (seen.has(key)) throw Error("授权报价含重复方案")
    seen.add(key)
    if (o.status === "sold_out") continue
    const identity = JSON.stringify([o.name, o.latitude, o.longitude])
    if (properties.has(o.hotelId) && properties.get(o.hotelId) !== identity) {
      throw Error("授权报价中的酒店名称或位置不一致")
    }
    properties.set(o.hotelId, identity)
    const until = o.freeCancellationUntil
    if (o.refundable !== (until !== null) ||
        (until && (Date.parse(until) <= now || Date.parse(until) >= Date.parse(q.checkOut) + 86400000))) {
      throw Error("授权报价退订条款冲突或已过期")
    }
    const km = distance(f, o.latitude, o.longitude)
    if (km > q.radius || (q.refundable && !o.refundable) || (q.score && (!o.rating || o.rating < q.score))) continue
    hotels.push({
      source: "授权源", id: "feed:" + o.hotelId, name: o.name, at,
      roomId: o.roomId, planId: o.planId, room: o.room, bed: o.bed, board: o.board,
      advertiser: o.advertiser, lat: o.latitude, lng: o.longitude, km,
      stars: o.stars ?? 0, rating: o.rating, image: "", url: o.bookingUrl,
      total: o.totalFen / 100, nightly: Math.round(o.totalFen / nights) / 100,
      included: true, refund: o.refundable, penalty: o.penalty,
      deadline: until ? new Date(until).toISOString() : undefined,
      payment: o.payment === "prepay" ? "预付" : "到店付", eligibility: "公开价",
    })
  }
  if (!complete && hotels.length === 0) throw Error("授权报价源本轮未完整返回可用报价")
  hotels.sort((a,b) => a.km - b.km || a.total - b.total)
  return {at, hotels, partial: !complete, cached, link: ""}
}
