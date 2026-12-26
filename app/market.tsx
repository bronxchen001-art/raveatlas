"use client"
import {useState} from 'react'
import {GitCompareArrows,MapPin,LoaderCircle,TrendingUp} from 'lucide-react'
import {type Query,type Hotel,type Market,type Quote,channel,uniqueChannels,nights,shift,match} from '@/lib/radar'
import {api,money,stamp} from './ui'

const same=(a:Hotel,b:Hotel)=>a.id===b.id&&channel(a)===channel(b)&&a.refund===b.refund&&a.included===b.included&&a.room===b.room&&a.board===b.board
export function MarketPanel({q,hotels,market}:{q:Query,hotels:Hotel[],market?:Market}){
 const [result,set]=useState<{old:Hotel,now:Hotel}[]>([]),[error,warn]=useState(''),[busy,wait]=useState(false)
 const rates=hotels.map(h=>h.nightly).sort((a,b)=>a-b)
 const median=(rates[Math.floor((rates.length-1)/2)]+rates[Math.floor(rates.length/2)])/2
 const next={...q,checkIn:shift(q.checkIn,7),checkOut:shift(q.checkOut,7)}
 const nearest=[...hotels].sort((a,b)=>a.km-b.km)[0]
 const best=match({hotels} as Quote,'')!
 const sources=uniqueChannels(hotels)
 async function compare(){
  wait(true);warn('')
  try{
   const r=await api<{quote?:Quote,error?:string}>({action:'search',q:next})
   if(!r.quote||r.error)throw Error(r.error||'没有找到下周的可比报价')
   const pairs=hotels.flatMap(now=>{const old=r.quote!.hotels.find(h=>same(h,now));return old?[{now,old}]:[]}).sort((a,b)=>Math.abs(b.now.total-b.old.total)-Math.abs(a.now.total-a.old.total))
   if(!pairs.length)throw Error('未找到酒店、渠道和已知条款都一致的报价，暂不计算差价。')
   set(pairs)
  }catch(e){warn((e as Error).message)}finally{wait(false)}
 }
 return <div className="market">
  <div className="market-cells">
   <div><small>最低均价 / 晚</small><strong className="accent">{money(rates[0])}</strong></div>
   <div><small>中位价 / 晚</small><strong>{money(median)}</strong></div>
   <div><small>最近酒店</small><strong>{nearest.km.toFixed(2)} <em>km</em></strong></div>
   <div><small>报价渠道</small><strong>{sources.length} <em>个</em></strong></div>
  </div>
  <p>{best.id===nearest.id?'最近的一家也是本次最低价。':best.total<nearest.total?'从最近的酒店换到最低价酒店，直线距离多 '+(best.km-nearest.km).toFixed(2)+' km，'+nights(q)+' 晚总价少 '+money(nearest.total-best.total)+'。':'最近酒店与最低价酒店的报价相同。'} 交通和房型请另行核对。</p>
  {market&&<small>{market.times>1?'近 7 天共 '+market.times+' 次有效查询，最低均价 '+money(market.low)+'，历次最低价平均 '+money(market.mean)+' / 晚。':'已记录首份报价，持续采集后可查看近 7 天的变化。'}</small>}
  {result.length>0?<div className="compare-table"><div><b>相同酒店与渠道</b><span>所选时段</span><span>一周后</span></div>{result.slice(0,6).map(({old,now})=><div key={now.id}><b>{now.name} · {channel(now)}</b><span>{money(now.nightly)}</span><span>{money(old.nightly)}</span></div>)}<small>对照日期 {next.checkIn} 至 {next.checkOut}，每晚均价。仅匹配同一平台酒店编号和已知条款，未披露的房型或税费可能不同。对照日期也可能碰上节假日。</small></div>:<button className="text-button" onClick={compare} disabled={busy}>{busy?<LoaderCircle size={16} className="spin"/>:<GitCompareArrows size={17}/>}与一周后同酒店比价</button>}
  {error&&<small>{error}</small>}
 </div>
}
export function Offers({h,q}:{h:Hotel,q:Query}){
 if(!h.offers||h.offers.length<2)return null
 return <details className="offers"><summary>{h.offers.length} 条平台报价</summary>
  {h.offers.map((o,i)=><a key={i} href={o.url} target="_blank" rel="noreferrer"><strong>{o.advertiser}</strong><span>{o.refund===true?'可免费取消':o.refund===false?'不可免费取消':'退订待确认'}</span><b>{money(o.total)} / {nights(q)} 晚</b></a>)}
  <small>报价可能包含不同房型，点选平台复核房型和税费。</small>
 </details>
}
export function routeLink(h:Hotel,f:{lat:number,lng:number}){
 if(h.lat==null||h.lng==null)return null
 return <a className="walk" rel="noreferrer" target="_blank" href={'https://www.google.com/maps/dir/?api=1&origin='+h.lat+','+h.lng+'&destination='+f.lat+','+f.lng+'&travelmode=walking'}><MapPin size={14}/>步行路线</a>
}
