"use client"
import {useEffect,useState} from 'react'
import {GitCompareArrows,MapPin,LoaderCircle} from 'lucide-react'
import {type Query,type Hotel,type Festival,amountInCents,nights,shift,roomKey,sourceName} from '@/lib/radar'
import {queryHotels,money,stamp} from './ui'
import './market.css'

const minute=60000
const attribution=(h:Hotel)=>{
 const source=sourceName(h.source)
 return h.advertiser&&h.advertiser!==source&&h.advertiser!==h.source ? h.advertiser+' · '+source : source
}
const taxes=(h:Hotel)=>h.included===true?'含税费':h.included===false?'另收税费':'税费待确认'
const hotelChannel=(h:Hotel)=>{
 if(!h.source||!h.id||(!h.advertiser&&h.source!=='OBO'))return ''
 return JSON.stringify([h.source,h.id,h.advertiser||'OBO Travel'])
}

// Compare cancellation policies relative to arrival. The same local cutoff a
// week later has a different UTC timestamp. Any other change blocks a delta.
function terms(h:Hotel,days:number) {
 if(!roomKey(h))return ''
 if(!h.refund)return roomKey(h)
 const ms=Date.parse(h.deadline||'')
 if(!Number.isFinite(ms)||ms<=Date.now())return ''
 return roomKey({...h,deadline:new Date(ms-days*86400000).toISOString()})
}
function reference(a:Hotel,b:Hotel) {
 const gaps=[]
 if(!a.roomId||!b.roomId||!a.room||!b.room||!a.bed||!b.bed)gaps.push('房型或床型')
 if(!a.planId||!b.planId||!a.board||!b.board||!a.payment||!b.payment||!a.eligibility||!b.eligibility)gaps.push('房价方案')
 if(a.included!==true||b.included!==true)gaps.push('含税总价')
 if([a,b].some(h=>h.refund==null||!h.penalty||(h.refund&&!h.deadline)))gaps.push('退订条款')
 return gaps.length?'仅供参考，'+gaps.join('、')+'未核实':'仅供参考，房型或条款不一致'
}

function compareRates(current:Hotel[],later:Hotel[]) {
 const groups=new Map<string,{first:Hotel[],second:Hotel[]}>()
 for(const h of current){
  const key=hotelChannel(h)
  if(!key)continue
  if(!groups.has(key))groups.set(key,{first:[],second:[]})
  groups.get(key)!.first.push(h)
 }
 for(const h of later)groups.get(hotelChannel(h))?.second.push(h)
 const byTotal=(a:Hotel,b:Hotel)=>a.total-b.total
 const pairs=[]
 for(const [id,{first,second}] of groups){
  if(!second.length)continue
  first.sort(byTotal)
  second.sort(byTotal)
  const plans=new Map(second.map(h=>[terms(h,7),h]))
  // Give priority to an identical offer. If none exists, show each period's
  // lowest listed rate for this channel without inferring equivalence.
  let a=first[0],b=second[0],exact=false
  for(const h of first){
   const signature=terms(h,0)
   const matched=signature&&plans.get(signature)
   if(matched){a=h;b=matched;exact=true;break}
  }
  const diff=exact?(amountInCents(b.total)-amountInCents(a.total))/100:null
  pairs.push({
   id,hotel:a.name,source:attribution(a),now:a.total,then:b.total,diff,
   detail:exact?[a.room,a.bed,a.board,taxes(a)].join(' · '):reference(a,b),
   firstAt:a.at,secondAt:b.at,
  })
 }
 return pairs.sort((a,b)=>Number(a.diff===null)-Number(b.diff===null)||a.now-b.now).slice(0,6)
}
type Result={pairs:ReturnType<typeof compareRates>,expires:number,partial:boolean}
function Comparison({q,hotels}:{q:Query,hotels:Hotel[]}){
 const [result,set]=useState<Result|null>(null),[error,warn]=useState(''),[busy,wait]=useState(false)
 const next={...q,checkIn:shift(q.checkIn,7),checkOut:shift(q.checkOut,7)}
 useEffect(()=>{
  if(!result)return
  const expires=result.expires
  function clearExpired(){if(Date.now()>=expires)set(null)}
  const timer=setTimeout(()=>set(null),Math.max(0,expires-Date.now()))
  document.addEventListener('visibilitychange',clearExpired)
  window.addEventListener('pageshow',clearExpired)
  return ()=>{
   clearTimeout(timer)
   document.removeEventListener('visibilitychange',clearExpired)
   window.removeEventListener('pageshow',clearExpired)
  }
 },[result])
 async function compare(){
  wait(true);warn('')
  try{
   const {quote,error}=await queryHotels(next)
   if(!quote||error)throw Error(error||'暂未取得一周后的报价')
   const pairs=compareRates(hotels,quote.hotels)
   if(!pairs.length)throw Error('两个时段没有同一酒店、同一渠道的报价。')
   const expires=Math.min(Date.now()+15*minute,...pairs.flatMap(p=>[p.firstAt,p.secondAt].map(s=>Date.parse(s||'')+30*minute)))
   if(!Number.isFinite(expires)||expires<=Date.now())throw Error('部分报价已过期，请刷新后再对照。')
   set({pairs,expires,partial:quote.partial})
  }catch(e){warn(e instanceof Error&&/[\u4e00-\u9fff]/.test(e.message)?e.message:'暂时无法查询一周后的报价，请重试。')}
  finally{wait(false)}
 }
 if(!result)return <>
  <button className="text-button" type="button" onClick={compare} disabled={busy}>
   {busy?<LoaderCircle size={16} className="spin"/>:<GitCompareArrows size={16}/>}
   {busy?'正在查询一周后的报价':'对照一周后的酒店报价'}
  </button>
  {error&&<small role="status">{error}</small>}
 </>
 return <div className="compare-table" aria-live="polite">
  <div className="compare-row"><b>同酒店、同渠道 · {nights(q)} 晚总价</b><span>所选日期</span><span>一周后</span></div>
  {result.pairs.map(p=><div className="compare-row" key={p.id}>
   <b>{p.hotel}<small>{p.source}</small></b>
   <span>{money(p.now)}</span><span>{money(p.then)}</span>
   <small className="compare-note">{p.detail}{p.diff!==null&&<strong className="accent"> · {p.diff===0?'两期总价相同':'一周后总价'+(p.diff>0?'高 ':'低 ')+money(Math.abs(p.diff))}</strong>}</small>
   <small className="compare-note">报价时间 {stamp(p.firstAt!)} / {stamp(p.secondAt!)}（北京时间）</small>
  </div>)}
  <small>对照日期 {next.checkIn} 至 {next.checkOut}{result.partial?'，仅取得部分报价':''}。每个酒店渠道展示一组，最多六组。仅在房型、方案、退订和含税条件一致时计算差价。对照结果最多保留 15 分钟。</small>
  <button type="button" className="text-button" onClick={()=>set(null)}>收起对照</button>
 </div>
}

export function MarketPanel({q,hotels}:{q:Query,hotels:Hotel[]}){
 if(!hotels.length)return null
 const rates=[...hotels].sort((a,b)=>a.total-b.total)
 const best=rates[0]
 const median=(rates[Math.floor((rates.length-1)/2)].total+rates[Math.floor(rates.length/2)].total)/(2*nights(q))
 const nearest=Math.min(...hotels.map(h=>h.km))
 const revision=JSON.stringify([q,hotels.map(h=>[h.id,h.roomId,h.planId,h.at,h.total,h.advertiser])])
 return <div className="market">
  <div className="market-cells">
   <div><small>样本低价 / 晚</small><strong className="accent">{money(best.nightly)}</strong></div>
   <div><small>中位价 / 晚</small><strong>{money(median)}</strong></div>
   <div><small>最短直线距离</small><strong>{nearest.toFixed(2)} <em>km</em></strong></div>
   <div><small>报价样本</small><strong>{hotels.length} <em>条</em></strong></div>
  </div>
  <p>本组低价来自 {best.name} · {attribution(best)}，{nights(q)} 晚共 {money(best.total)}，{taxes(best)}。{best.source==='OBO'?'退款条件须在 OBO Travel 房型页核实。':''}</p>
  <small>仅统计当前列表的报价。同店可有多个方案，实际步行距离请查路线。</small>
  <Comparison key={revision} q={q} hotels={hotels}/>
 </div>
}

export function Offers({h,q}:{h:Hotel,q:Query}){
 if(!h.offers||h.offers.length<2)return null
 return <details className="offers"><summary>{sourceName(h.source)} · {h.offers.length} 条平台报价</summary>
  {h.offers.map((o,i)=><a key={i} href={o.url} target="_blank" rel="noreferrer">
   <strong>{o.advertiser}</strong>
   <span>{o.refund===false?'不可免费取消':h.source==='OBO'||o.refund==null?'退订待核实':'标注可免费取消'}</span>
   <b>{money(o.total)} / {nights(q)} 晚</b>
  </a>)}
  <small>各渠道可能对应不同房型，请在预订页核对税费、取消期限和罚则。</small>
 </details>
}

export function routeLink(h:Hotel,f:Pick<Festival,'lat'|'lng'|'region'|'city'>){
 const mainland=f.region==='中国内地'
 if(!mainland&&(h.lat==null||h.lng==null))return null
 // AMap expects a different coordinate system. Use hotel and city names.
 const url=mainland?'https://uri.amap.com/search?'+new URLSearchParams({keyword:h.name,city:f.city,view:'map',src:'RaveAtlas'}):
  'https://www.google.com/maps/dir/?api=1&origin='+h.lat+','+h.lng+'&destination='+f.lat+','+f.lng+'&travelmode=walking'
 return <a className="walk" rel="noreferrer" target="_blank" href={url}><MapPin size={14}/>{mainland?'高德查酒店':'步行路线'}</a>
}
