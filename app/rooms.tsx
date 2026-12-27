"use client"

import { useEffect, useRef, useState } from "react"
import { BedDouble, CheckCircle2, ChevronDown, ExternalLink, LoaderCircle, ShieldCheck } from "lucide-react"
import type { Hotel, Query } from "@/lib/radar"
import { nights } from "@/lib/radar"
import type { RoomOption, RoomResult } from "@/lib/rooms"
import { api, money, stamp } from "./ui"
import "./rooms.css"

type Props = { h: Hotel, q: Query }
const taxes = (name: string, value: boolean | null) =>
  value === null ? name+"待确认" : value ? "已含"+name : "另收"+name

function Terms({offer:o}: {offer: RoomOption}) {
  const p = o.policy
  if (!p) return null
  return <div className="obo-terms">
    <strong><CheckCircle2 size={15}/> {p.changed ? "价格有变，已更新至最新总价" : "已核对总价和退订条款"}</strong>
    <div>{p.cancellation}{p.deadline && " · 截止 "+p.deadline}</div>
    {p.label && <div>{p.label}</div>}
    {p.penalties.map((penalty,i)=><div key={i}>
      {penalty.from && "从 "+penalty.from+" 起"}{penalty.to && " 至 "+penalty.to} · 取消费 {penalty.cost}
    </div>)}
    {p.restrictions.map((line,i)=><div key={i}>{line}</div>)}
    <p>条款日期按平台原文显示，未注明的时点和时区请在预订页确认。</p>
    <a href={o.url} target="_blank" rel="noopener noreferrer">前往 OBO Travel 核对并预订 <ExternalLink size={14}/></a>
  </div>
}

export function RoomOffers({h,q}: Props) {
  if (h.source !== "OBO") return null
  return <Options key={JSON.stringify([h.id,h.at,q])} h={h} q={q}/>
}

function Options({h,q}: Props) {
  const [open,show] = useState(false)
  const [data,setData] = useState<RoomResult|null>(null)
  const [busy,pending] = useState("")
  const [error,warn] = useState("")
  const [all,expand] = useState(false)
  // Invalidate late responses on collapse, expiry, navigation or query changes.
  const request = useRef(0)
  const expires = data?.expires
  useEffect(()=>{
    const invalidate = ()=>{request.current++}
    const clear = ()=>{
      invalidate()
      setData(null)
      expand(false)
      pending("")
      warn("本次房型报价已失效，请重新查询。")
    }
    const check = ()=>{ if (expires && expires<=Date.now()) clear() }
    const timer = expires ? setTimeout(clear,Math.max(0,expires-Date.now())) : undefined
    window.addEventListener("pagehide",clear)
    document.addEventListener("visibilitychange",check)
    return ()=>{
      clearTimeout(timer)
      window.removeEventListener("pagehide",clear)
      document.removeEventListener("visibilitychange",check)
      invalidate()
    }
  },[expires])

  async function load(id?:string) {
    if (busy) return
    if (id && (!data || data.expires<=Date.now())) {
      setData(null)
      warn("本次房型报价已失效，请重新查询。")
      return
    }
    const serial=++request.current
    show(true)
    warn("")
    pending(id || "list")
    try {
      const response=await api<RoomResult>({action:"rooms",q,hotelId:h.id,offerId:id})
      if(serial!==request.current) return
      if(!response.offers?.length || !Number.isFinite(response.expires) || response.expires<=Date.now()) {
        throw Error("报价已过期，请重新查看房型。")
      }
      if(!id || !data) setData(response)
      else {
        const confirmed=response.offers.find(o=>o.id===id)
        if(!confirmed?.policy) throw Error("未能核验退订条款，请重新查看房型。")
        if(data.expires<=Date.now()) throw Error("报价已过期，请重新查看房型。")
        setData({
          ...data, expires:Math.min(data.expires,response.expires),
          offers:data.offers.map(o=>o.id===id ? confirmed : o),
        })
      }
    } catch(e) {
      if(serial!==request.current) return
      const message=e instanceof Error && /[\u4e00-\u9fff]/.test(e.message) ? e.message : "连接中断，请稍后重试。"
      if(message.includes("过期")) setData(null)
      warn(message)
    } finally {
      if(serial===request.current) pending("")
    }
  }
  function close() {
    request.current++
    show(false)
    pending("")
    warn("")
    setData(null)
    expand(false)
  }
  return <div className="obo-rooms">
    <button type="button" className="obo-trigger" aria-expanded={open} onClick={()=>open ? close() : load()}>
      <BedDouble size={16}/>{open?"收起房型":"查看房型与退订条款"}<ChevronDown size={15}/>
    </button>
    {open && <div className="obo-panel">
      <div className="obo-head"><b>OBO Travel</b> · {q.adults} 人 1 间 · {nights(q)} 晚
        {data && <span>{data.partial?"部分报价 · ":""}{stamp(data.expires)} 前有效（北京时间）</span>}
      </div>
      {busy==="list" && <div role="status" className="obo-status"><LoaderCircle className="spin" size={15}/>正在查询房型和税费</div>}
      {error && <div className="obo-warning" role="alert">{error}
        {!data && <button type="button" disabled={!!busy} onClick={()=>load()}>重新查询</button>}
      </div>}
      {data && <>
        {(all ? data.offers : data.offers.slice(0,3)).map(o=><div className="obo-item" key={o.id}>
          <div className="obo-identity">
            <div><b>{o.room}</b>{o.beds && !o.room.includes(o.beds) && " · "+o.beds}</div>
            <div>{o.board} · {o.payment}{o.chargeAt && " · "+o.chargeAt}{o.request && " · 需酒店确认"}</div>
            <div>{taxes("税款",o.taxes)} · {taxes("费用",o.fees)}</div>
            {o.extras.map((cost,i)=><div key={i}>{cost}</div>)}
            {(o.inclusions || o.paymentNote) && <details><summary>税费与付款原文</summary>
              {o.inclusions && <p>{o.inclusions}</p>}
              {o.paymentNote && <p>{o.paymentNote}</p>}
            </details>}
          </div>
          <div className="obo-amount">
            <div>总价 <b>{money(o.total)}</b></div>
            <div>均价 {money(o.nightly)} / 晚</div>
            {!o.policy && <button type="button" disabled={!!busy} onClick={()=>load(o.id)}>
              {busy===o.id?<LoaderCircle className="spin" size={15}/>:<ShieldCheck size={15}/>}
              {busy===o.id?"核验中":"核验价格与退订"}
            </button>}
          </div>
          {o.policy && <Terms offer={o}/>}
        </div>)}
        {data.offers.length>3 && <button type="button" className="obo-more" onClick={()=>expand(!all)}>
          {all?"收起更多房型":"查看其余 "+(data.offers.length-3)+" 条报价"}
        </button>}
        <p className="obo-foot">报价有效期仅指查询链接的使用期限。房价和余量随时可能变化，最终以预订页为准。</p>
      </>}
    </div>}
  </div>
}
