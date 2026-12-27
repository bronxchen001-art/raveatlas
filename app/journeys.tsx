"use client"
import { useState } from "react"
import { BedDouble, CalendarDays, CalendarPlus, CalendarRange, ChevronDown, Compass, Headphones, MapPin, RotateCcw, Search, TriangleAlert, X } from "lucide-react"
import { events, photo, place } from "@/lib/events"
import { type Festival, type Watch, day, defaultQuery, nights, today } from "@/lib/radar"
import { type Actions, Like, PillSelect, Stay, dateName, money, saveICS, short, span, stamp } from "./ui"
import "./journeys.css"

const byDate = (a: Festival,b: Festival) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name,"zh-CN")
const normalize = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f\s.·"'’()_-]/g,"").replace(/ø/g,"o")
const picks = ["Armin van Buuren","Hardwell","Alan Walker","MORTEN","Major Lazer","Porter Robinson","Carl Cox","R3HAB","Cosmic Gate","Jeff Mills"]
const spotlights = ["storm-shenzhen","siam-songkran","edc-guangzhou","electric-bloom","void-fest","zamna-goa","blak-festival"]
function featured(f: Festival) {
  const index = spotlights.indexOf(f.id)
  return index < 0 ? spotlights.length : index
}
function Bill({f,query,a}:{f:Festival,query:string,a:Actions}) {
  const [expanded,setExpanded] = useState(false)
  const lineup = f.lineup ?? []
  const found = (who: string) => !!query && normalize(who).includes(query)
  const hits = lineup.filter(found)
  const ordered = [...hits,...lineup.filter(who=>!found(who))]
  const preview = Math.max(5,hits.length)
  const shown = expanded ? ordered : ordered.slice(0,preview)
  return <article className="jr-bill">
    <button onClick={()=>a.details(f)} className="jr-photo">
      <img src={photo(f)} loading="lazy" alt=""/>
      <span><CalendarDays size={16}/>{span(f)}</span>
      <strong>{f.name}</strong>
      <span><MapPin size={15}/>{place(f)}</span>
    </button>
    <Like f={f} a={a}/>
    <div className="jr-artists">
      <p>{shown.map(who=><span key={who} className={found(who)?"accent":undefined}>{who}</span>)}</p>
      {ordered.length>preview && <button className="quiet" onClick={()=>setExpanded(!expanded)} aria-expanded={expanded}>
        {expanded?"收起阵容":`全部 ${ordered.length} 组`}<ChevronDown size={16}/></button>}
    </div>
    <div className="jr-ends">
      <a href={f.artistSource||f.source} target="_blank" rel="noreferrer">阵容来源</a>
      <Stay a={a} f={f} small/>
    </div>
  </article>
}

export function Lineups({list,a}:{list:Festival[],a:Actions}) {
  const [word,setWord] = useState(""), [region,setRegion] = useState(""), [month,setMonth] = useState("")
  const query = normalize(word)
  const months = [...new Set(list.flatMap(f=>[f.start.slice(0,7),f.end.slice(0,7)]))].sort()
  const regions = [...new Set(list.map(f=>f.region))]
  const local = list.filter(f=>(!region||f.region===region)&&(!month||f.start<=month+"-31"&&f.end>=month+"-01"))
  const DJs = local.flatMap(f=>f.lineup??[]).map(normalize)
  const suggestions = picks.filter(p=>DJs.some(who=>who.includes(normalize(p)))).slice(0,6)
  const results = local.filter(f=>!query||[f.name,f.city,f.region,...(f.lineup??[])].some(v=>normalize(v).includes(query)))
  const filtered = !!(word||region||month)
  const booked = results.filter(f=>f.lineup?.length).sort((a,b)=>(filtered?0:featured(a)-featured(b))||byDate(a,b))
  const pending = results.filter(f=>!f.lineup?.length).sort(byDate)
  function clear(){setWord("");setMonth("");setRegion("")}
  return <section className="wrap inner jr">
    <div className="section-line"><h2 className="section-title"><i aria-hidden="true"/>DJ 阵容</h2>
      {filtered && <button className="quiet" onClick={clear}><RotateCcw size={16}/>清除筛选</button>}
    </div>
    <div className="jr-filters">
      <div role="search" className="find">
        <Search size={19}/><input aria-label="搜索 DJ、组合、电音节或城市" value={word} placeholder="搜索 DJ、组合、电音节或城市" onChange={e=>setWord(e.target.value)} onKeyDown={e=>{if(e.key==="Escape")setWord("")}}/>
        {word && <button aria-label="清除搜索" className="quiet" onClick={()=>setWord("")}><X size={18}/></button>}
      </div>
      <PillSelect label="阵容地区" value={region} onChange={setRegion} icon={<MapPin size={16}/>}>
        <option value="">全部地区</option>{regions.map(r=><option key={r}>{r}</option>)}
      </PillSelect>
      <PillSelect label="演出月份" value={month} onChange={setMonth} icon={<CalendarDays size={16}/>}>
        <option value="">全部月份</option>{months.map(m=><option key={m} value={m}>{dateName(m)}</option>)}
      </PillSelect>
    </div>
    {!!suggestions.length && <div className="jr-shortcuts">
      <span><Headphones size={16}/>热门 DJ</span>
      {suggestions.map(p=><button key={p} aria-pressed={word===p} onClick={()=>setWord(word===p?"":p)}>{p}</button>)}
    </div>}
    {!!booked.length && <>
      <h3 className="jr-sub" aria-live="polite">{filtered?"匹配阵容":"推荐阵容"}<small>{booked.length} 场</small></h3>
      <div className="jr-bills">{booked.map(f=><Bill key={f.id} f={f} query={query} a={a}/>)}</div>
    </>}
    {!results.length && <div className="empty" role="status"><Search/><h3>没有找到匹配的阵容</h3><p>试试艺名的一部分，或更换地区和月份。</p>
      {filtered && <button className="outline" onClick={clear}>清除筛选</button>}</div>}
    {!!pending.length && <div>
      <h3 className="jr-sub">阵容待公布<small>{pending.length} 场</small></h3>
      {pending.map(f=><div key={f.id} className="agenda">
        <button onClick={()=>a.details(f)}><img src={photo(f)} alt="" loading="lazy"/><span><strong>{f.name}</strong><small>{span(f)}　{place(f)}</small></span></button>
        <Like a={a} f={f}/><Stay a={a} f={f} small/>
      </div>)}
    </div>}
  </section>
}

const overlaps = (f:Festival,g:Festival) => f.id!==g.id && f.start<=g.end && g.start<=f.end
function StayEstimate({f,watches,a}:{f:Festival,watches:Watch[],a:Actions}) {
  const [selected,select] = useState("")
  const w = watches.find(w=>w.id===selected) ?? watches.find(w=>w.q.checkIn>today()&&!w.error&&w.current) ?? watches[0]
  const q = w?.q ?? defaultQuery(f)
  const quote = a.profile.prices?.[f.id]
  const at = w ? w.at : quote?.at
  const total = w ? w.current?.total : quote && quote.count>0 ? quote.min*nights(q) : undefined
  const hasPrice = !!total && total>0 && Number.isFinite(total) && !!at && Number.isFinite(Date.parse(at))
  const outdated = hasPrice && (w?.error || q.checkIn<=today() || Date.now()-Date.parse(at!)>12*3600000)
  const context = w ? w.name : `场馆 ${q.radius} km 内${hasPrice?" · "+quote?.count+" 条报价":""}`
  return <div className="jr-estimate">
    {watches.length>1 ? <PillSelect label={f.name+" 住宿监控"} value={w.id} onChange={select}>
      {watches.map(item=><option key={item.id} value={item.id}>{item.name} · {short(item.q.checkIn)}–{short(item.q.checkOut)} · {item.q.adults} 人 · {item.q.radius} km{item.q.refundable?" · 免费取消":""}{item.q.score?" · "+item.q.score+" 分以上":""}</option>)}
    </PillSelect> : <small>{context}</small>}
    <div className="jr-amount">{hasPrice ? <><strong>{money(total)}</strong>{outdated?"上次报价":w?w.automatic?"监控总价":"个人记录":"起 · "+quote?.source}</> : "暂无住宿报价"}</div>
    <small>{short(q.checkIn)} – {short(q.checkOut)} · {nights(q)} 晚 · {q.adults} 人 1 间</small>
    {hasPrice && <small>{stamp(at!)} 北京时间{(w ? w.partial : quote?.partial)?" · 部分报价":""}</small>}
    <button className="small-stay" onClick={()=>a.hotels(f,q)}><BedDouble size={17}/>查看周边酒店</button>
  </div>
}
function TripRow({f,conflicts,a,now}:{f:Festival,conflicts:Festival[],a:Actions,now:string}) {
  const watches = a.profile.watches.filter(w=>w.q.event===f.id)
  const days = (Date.parse(f.start)-Date.parse(now))/day
  const date = f.start.slice(-2)
  return <article className="jr-trip">
    <time dateTime={f.start}><b>{date}</b>周{"日一二三四五六"[new Date(f.start).getUTCDay()]}</time>
    <div className="jr-trip-card">
      <div className="jr-route">
        <button onClick={()=>a.details(f)} className="jr-event">
          <img src={photo(f)} alt="" loading="lazy"/>
          <span><small className="accent">{place(f)} · {days>0?`还有 ${days} 天`:"进行中"}</small><strong>{f.name}</strong>
          <small>{span(f)}</small><small>{f.venue}</small></span>
        </button>
        <div className="jr-links">
          <Like f={f} a={a}/>
          <button className="quiet" onClick={()=>saveICS(f)}><CalendarPlus size={17}/>存到日历</button>
          {watches.length>0 && <span>房价监控 {watches.length} 项</span>}
        </div>
        {!!conflicts.length && <div className="jr-conflicts">
          <TriangleAlert size={16}/><span>日期冲突</span>
          {conflicts.map(g=><button key={g.id} onClick={()=>a.details(g)}>{g.name} · {g.city}</button>)}
        </div>}
      </div>
      <StayEstimate f={f} watches={watches} a={a}/>
    </div>
  </article>
}

export function Trips({a,discover}:{a:Actions,discover:()=>void}) {
  const [clashOnly,setClashOnly] = useState(false)
  const now = today()
  const ids = new Set([...a.profile.likes,...a.profile.watches.map(w=>w.q.event)])
  const all = events.filter(f=>ids.has(f.id)).sort(byDate)
  const past = all.filter(f=>f.end<now).reverse()
  const upcoming = all.filter(f=>f.end>=now)
  const rows = upcoming.map(f=>({f,conflicts:upcoming.filter(g=>overlaps(f,g))}))
  const clashing = rows.filter(r=>r.conflicts.length)
  const only = clashOnly && !!clashing.length
  const shown = only?clashing:rows
  const months = [...new Set(shown.map(r=>r.f.start.slice(0,7)))]
  const suggestions = upcoming.length ? [] : events.filter(f=>f.start>now)
    .sort((a,b)=>featured(a)-featured(b)||byDate(a,b)).slice(0,3)
  return <section className="wrap inner jr">
    <div className="section-line"><h2 className="section-title"><i aria-hidden="true"/>我的行程</h2>
      {!!upcoming.length && <button onClick={discover} className="outline"><Compass size={17}/>发现电音节</button>}
    </div>
    {!upcoming.length ? <div className="empty monitor-intro">
      <CalendarRange/><h3>还没有即将出发的行程</h3>
      <p>收藏电音节或监控周边房价后，行程会自动按日期排列。</p>
      <button onClick={discover} className="primary">发现电音节</button>
    </div> : <>
      <div className="jr-summary">
        <span>收藏或监控了 <b>{upcoming.length}</b> 场演出，覆盖 <b>{new Set(upcoming.map(f=>f.city)).size}</b> 座城市</span>
        {!!clashing.length && <button aria-pressed={only} onClick={()=>setClashOnly(!only)}><TriangleAlert size={16}/>{only?"查看全部行程":`查看 ${clashing.length} 场日期冲突`}</button>}
      </div>
      {months.map(month=><section key={month}>
        <h3 className="jr-month">{dateName(month)}</h3>
        {shown.filter(({f})=>f.start.startsWith(month)).map(({f,conflicts})=><TripRow f={f} conflicts={conflicts} a={a} key={f.id} now={now}/>)}
      </section>)}
      <p className="fine">冲突按演出日期判断。住宿估算按场馆周边已查到的最低每晚均价和晚数计算，已监控的行程显示对应入住条件的报价。税费和可售房型请在预订时确认。</p>
    </>}
    {!!suggestions.length && <section><h3 className="jr-sub">推荐行程</h3>
      {suggestions.map(f=><div key={f.id} className="agenda">
        <button onClick={()=>a.details(f)}><img src={photo(f)} alt=""/><span><strong>{f.name}</strong><small>{span(f)}　{place(f)}</small></span></button>
        <Like a={a} f={f}/><Stay a={a} f={f} small/>
      </div>)}
    </section>}
    {!!past.length && <details className="jr-past"><summary>已结束的演出 · {past.length} 场</summary>
      {past.map(f=><div key={f.id} className="agenda">
        <button onClick={()=>a.details(f)}><img alt="" loading="lazy" src={photo(f)}/><span><strong>{f.name}</strong><small>{span(f)}　{place(f)}</small></span></button>
        <Like f={f} a={a}/>
      </div>)}
    </details>}
  </section>
}
