"use client"
import {useState} from "react"
import {BusFront, Calculator, ChevronDown, MapPin} from "lucide-react"
import {type Festival, type Hotel, type Query, nights} from "@/lib/radar"
import {mapUrl} from "@/lib/events"
import {money, PillSelect, stamp} from "./ui"
import "./transport.css"

// Event-specific guidance must never silently carry over to the next edition.
type Info = {text:string, label:string, href:string}
const guides:Record<string,Info> = {
  "storm-shenzhen/2026-12-31":{
    text:"地铁 12、20 号线国展站 C1、C2 口通往南登录大厅。7 号馆检票口和跨年散场安排请看当日公告，提前核对返程末班车。",
    label:"展馆交通指南",href:"https://www.shenzhen-world.com/overview/traffic/index.html"
  },
  "psychedelic-taipei/2026-12-31":{
    text:"捷运松山新店线公馆站 4 号口通往自来水博物馆区。跨年演出持续到清晨，请核对当天开放的出入口及首班车。",
    label:"园区交通指南",href:"https://waterpark.water.gov.taipei/cp.aspx?n=43358D64BF344D31&s=862D3824D8BE9C75"
  },
  "electric-bloom/2027-01-02":{
    text:"可用港铁红磡站街道图规划步行路线。临时出入口和散场人流管制请以当日指引为准。",
    label:"红磡站街道图",href:"https://www.mtr.com.hk/archive/ch/services/maps/huh.pdf"
  },
  "siam-songkran/2027-04-10":{
    text:"2027 年泼水节交通指引和接驳安排待公布。场地位于 RCA 街区，节日期间请预留时间。",
    label:"SIAM 出行问答",href:"https://www.siamsongkran.info/"
  },
  "tomorrowland-thailand/2027-12-10":{
    text:"官方酒店套餐包含往返接驳。这里的独立酒店报价不代表享有套餐权益，2027 年班次和上车点请另行确认。",
    label:"官方套餐与接驳",href:"https://thailand.tomorrowland.com/en/practical/how-to-get-there/"
  },
  "edc-thailand/2027-12-17":{
    text:"2027 年普吉岛场次的接驳站点和班次待公布。订房前请核对回程站点与酒店的实际距离。",
    label:"EDC 接驳公告",href:"https://thailand.edc.com/en/travel/shuttles/"
  },
  "sentosa-bubbles/2026-12-31":{
    text:"岛内巴士 A、B 线可到 Beach Station，再步行前往 +Twelve。派对持续到凌晨 2 点，请另行确认离岛交通。",
    label:"圣淘沙到达指南",href:"https://www.sentosa.com.sg/things-to-do/dining/twelve-beach-club/"
  }
}

// Use name-based lookup on AMap. The venue's WGS84 reference point must
// not be interpreted as a GCJ-02 map position. Only public venue data leaves.
const poi:Record<string,string> = {
  "storm-shenzhen":"深圳国际会展中心7号馆","edc-guangzhou":"广州新门户音乐公园",
  "rentz-shenzhen":"POSE LIVE SHOW","pillbox-beijing":"郎园Station",
  "time-lighthouse":"蛙厂RMMF杭州池塘店","hvob-guangzhou":"南洲路154号侨建HICITY",
  "hvob-shanghai":"曹杨路1026号虎牙上海竞演中心","rentz-chengdu":"小酒馆万象城店"
}
export function venueMap(f:Festival){
  if(f.region!=="中国内地")return mapUrl(f)
  return "https://uri.amap.com/search?"+new URLSearchParams({keyword:poi[f.id]||f.venue,city:f.city,view:"map",src:"RaveAtlas"})
}
export function TransferInfo({f}:{f:Festival}){
  const guide=guides[f.id+"/"+f.start]
  return <div className="tf-guide">
    <div><BusFront size={16}/><b>散场交通</b>
      <a href={venueMap(f)} target="_blank" rel="noreferrer"><MapPin size={15}/>{f.region==="中国内地"?"高德查场馆":"查看场馆地图"}</a>
    </div>
    <p>{guide?.text||"本场接驳安排待确认。请核对散场出口、返程末班车和夜间上车点。"}
      {" "}<a href={guide?.href||f.source} target="_blank" rel="noreferrer">{guide?.label||"活动信息"}</a>
    </p>
  </div>
}

const source=(h:Hotel)=>h.source==="OBO"?"OBO Travel":h.source||"未知来源"
const identity=(h:Hotel)=>h.name.normalize("NFKC").toLowerCase().replace(/[\s·.,，\-()（）]/g,"")
function different(a:Hotel,b:Hotel){
  if(a.id===b.id||identity(a)===identity(b))return false
  return a.lat==null||a.lng==null||a.lat!==b.lat||a.lng!==b.lng
}
// Keep amounts in fen. A missing or invalid budget cannot produce a total.
function parseFare(raw:string){
  const s=raw.trim()
  if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(s))return null
  return Math.round(Number(s)*100)
}
function compare(a:Hotel,b:Hotel){
  return a.total-b.total||a.km-b.km
}
function Budget({q,hotels}:{q:Query,hotels:Hotel[]}){
  const [ids,choose]=useState<string[]>([])
  const [fares,edit]=useState<Record<string,string>>({})
  const first=hotels.find(h=>h.id===ids[0])??hotels[0]
  const other=hotels.filter(h=>different(h,first)).sort(compare)
  const second=other.find(h=>h.id===ids[1])??other[0]
  const pair=second?[first,second]:[first]
  const panels=pair.map((h,i)=>{
    const raw=fares[h.id]??""
    const fare=parseFare(raw)
    const amount=fare===null?null:Math.round(h.total*100)+fare
    return {h,raw,amount,label:i===0?"A":"B"}
  })
  const [a,b]=panels
  const pending=panels.filter(p=>p.amount===null).map(p=>p.label)
  const diff=a.amount!==null&&b?.amount!=null?(a.amount-b.amount)/100:null
  const unconfirmed=pair.some(h=>h.included!==true)
  function change(index:number,id:string){
    const selected=hotels.find(h=>h.id===id)!
    const previous=pair[1-index]
    const alternate=previous&&different(selected,previous)?previous:pair[index]
    choose(index===0?[id,alternate.id]:[alternate.id,id])
  }
  return <div className="tf-budget">
    <p>{q.checkIn} 至 {q.checkOut} · {nights(q)} 晚 · {q.adults} 人 1 间</p>
    <small>填入所有同行者在演出期间往返酒店和场馆的交通费总额。全程免费可填 0。</small>
    <div className="tf-plans">
      {panels.map(({h,raw,amount,label},i)=><section key={label}>
        <div className="tf-label"><b>方案 {label}</b><span>直线 {h.km.toFixed(2)} km</span></div>
        <PillSelect label={"方案 "+label+" 酒店"} value={h.id} onChange={id=>change(i,id)}>
          {hotels.map(item=><option key={item.id} value={item.id}>{item.name} · {money(item.total)} · {source(item)}</option>)}
        </PillSelect>
        <div className="tf-rent">{nights(q)} 晚房费 <b>{money(h.total)}</b>
          <span className={h.included===true?"":"tf-warn"}>{h.included===true?"已含税费":h.included===false?"另收税费":"税费待确认"}</span>
        </div>
        <small>{source(h)}{h.advertiser&&h.advertiser!==source(h)?" · "+h.advertiser:""}{h.at&&" · "+stamp(h.at)}</small>
        <label>全程往返交通费
          <span><b>¥</b><input inputMode="decimal" autoComplete="off" aria-label={"方案 "+label+" 全程往返交通费"} value={raw}
            placeholder="待填写" maxLength={11} onChange={e=>edit({...fares,[h.id]:e.target.value})} aria-invalid={!!raw&&amount===null}/>
          </span>
        </label>
        {!!raw&&amount===null&&<small className="tf-warn">请输入非负金额，最多两位小数。</small>}
        <div className="tf-total">
          <div><small>合计估算</small><b>{amount===null?"—":money(amount/100)}</b></div>
          <div><small>人均估算</small><b>{amount===null?"—":money(amount/(q.adults*100))}</b></div>
        </div>
      </section>)}
    </div>
    <div role="status" className="tf-outcome">
      {!second?"当前仅一家可选，扩大范围后可比较两家酒店。":diff===null?`待填写方案 ${pending.join("、")} 的交通费`:diff===0?"按已知费用，两种方案合计相同。":
        `按已知费用，方案 ${diff<0?"A":"B"} 合计少 ${money(Math.abs(diff))}，人均少 ${money(Math.abs(diff)/q.adults)}。`}
    </div>
    <small className={unconfirmed?"tf-warn":""}>{unconfirmed?"另收或未确认的税费没有计入，最终价差可能变化。":""}房型和退订条件可能不同，请核对预订页。</small>
  </div>
}

export function Transport({f,q,hotels}:{f:Festival,q:Query,hotels:Hotel[]}){
  const list=hotels.filter(h=>Number.isFinite(h.total)&&h.total>0).sort((a,b)=>a.km-b.km||compare(a,b)).filter((h,i,rows)=>rows.findIndex(x=>x.id===h.id)===i)
  return <details className="tf-panel">
    <summary><Calculator size={17}/>{list.length?"散场交通与人均预算":"散场交通"}<ChevronDown size={16}/></summary>
    <TransferInfo f={f}/>
    {!!list.length&&<Budget key={JSON.stringify(q)} q={q} hotels={list}/>}
  </details>
}
