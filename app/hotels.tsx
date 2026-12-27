"use client"
import {useEffect,useState,useRef} from 'react'
import {BellRing,Bell,MapPin,BedDouble,Check,RotateCw,LoaderCircle,Map as MapIcon,List} from 'lucide-react'
import {type Festival,type Hotel,type Query,type Quote,type Watch,defaultQuery,nights,parseQuery,shift,today,channel,sourceName,roomKey,offerKey} from '@/lib/radar'
import {type Actions,queryHotels,Modal,PillSelect,money,stamp} from './ui'
import {StayMap} from './staymap'
import {MarketPanel, Offers, routeLink} from './market'
import {RoomOffers} from './rooms'
import {Transport,venueMap} from './transport'
import {PlanForm} from './tracking'
export {Monitor} from './tracking'
const ids=(q:Query)=>JSON.stringify({...q,score:q.score||0})
type ResponseData={quote:Quote|null,error:string|null,link?:string}
const noCheck=(f:Festival)=>f.start<=today()
export function Hotels({a,f,initial,watchId,close,monitor}:{a:Actions,f:Festival,initial?:Query,watchId?:string,close:()=>void,monitor:()=>void}){
 const followed=a.profile.watches.find(w=>w.id===watchId)
 const [q,set]=useState<Query>(initial||defaultQuery(f)),[request,submit]=useState<Query|null>(initial&&initial.checkIn>today()?initial:noCheck(f)?null:defaultQuery(f))
 const [data,save]=useState<ResponseData|null>(null),[busy,wait]=useState(!!request),[order,sort]=useState('距离优先'),[error,warn]=useState('')
 const [map,show]=useState(false),[focus,locate]=useState(''),[budget,cap]=useState(''),[vendor,pick]=useState('')
 const [track,edit]=useState<{h:Hotel|null;prior?:Watch}|null>(null)
 const seq=useRef(0)
 const dirty=!request||ids(request)!==ids(q)
 const quote=data?.quote,all=quote?.hotels||[],hotels=all.filter(h=>(!budget||h.nightly<=Number(budget))&&(!vendor||channel(h)===vendor)).sort((a,b)=>order==='价格由低到高'?a.total-b.total:order==='高分优先'?(b.rating||0)-(a.rating||0):a.km-b.km)
 const pinned=followed?.hotelId
 if(pinned)hotels.sort((x,y)=>Number(y.id===pinned)-Number(x.id===pinned))
 const candidates=hotels.filter(h=>!pinned||pinned===h.id)
 const lowest=[...candidates].sort((x,y)=>x.total-y.total)[0]
 const vendors=Array.from(new Set(all.map(channel)))
 function choosePin(id:string){locate(id);requestAnimationFrame(()=>document.getElementById('hotel-'+id)?.scrollIntoView({block:'center',behavior:'smooth'}))}
 async function load(input:Query,force=false){
  try{parseQuery(input)}catch(e){warn((e as Error).message);return}
  const n=++seq.current;pick('');cap('');locate('');wait(true);submit(input);save(null);warn('')
  try{const r=await queryHotels(input);if(seq.current===n){save(r);if(r.quote)a.remember(input,r.quote);a.sync()}}catch{if(seq.current===n)warn('查询连接中断，请稍后再试')}finally{if(seq.current===n)wait(false)}
 }
 useEffect(()=>{if(request)load(request);return ()=>{seq.current++}},[])
 useEffect(()=>{
   if(!quote)return
   const clear=()=>{save(null);edit(null);warn('本次查价已过期，请重新查询。')}
   const timer=setTimeout(clear,Math.max(0,Date.parse(quote.at)+30*60000-Date.now()))
   window.addEventListener('pagehide',clear)
   return ()=>{clearTimeout(timer);window.removeEventListener('pagehide',clear)}
 },[quote])
 const existing=(h:Hotel|null)=>a.profile.watches.find(w=>w.hotelId===(h?.id||'')&&ids(w.q)===ids(q))
 function change(partial:Partial<Query>){set({...q,...partial});warn('');show(false)}
 function follow(h:Hotel|null){const prior=existing(h);if(!h&&prior){monitor();return}edit({h,prior});requestAnimationFrame(()=>document.querySelector('dialog[open]')?.scrollTo(0,0))}
 const details=(h:Hotel)=>[h.rating?h.rating+'/10':'',h.stars?h.stars+' 星':'','约 '+h.km.toFixed(2)+' km',h.refund===null?'退订待确认':h.refund?'可免费取消':'不可免费取消',h.included===null?'税费待确认':h.included?'含税费':'另收税费'].filter(Boolean).join(' · ')
 return <Modal label="周边酒店" close={close} wide={!track}>
  {track?<div className="pad"><PlanForm a={a} f={f} q={q} h={track.h} cancel={()=>edit(null)} done={monitor}/></div>:<div className="pad hotels">
   <h2>周边酒店</h2>
   <div className="stay-head"><b>{f.name}</b> <a href={venueMap(f)} target="_blank" rel="noreferrer"><MapPin size={16}/>{f.venue}</a></div>
   <form className="criteria" onSubmit={e=>{e.preventDefault();load(q,!dirty)}}>
    <label>入住<input required type="date" value={q.checkIn} min={shift(today(),1)} max={shift(today(),400)} onChange={e=>{const checkIn=e.target.value;change({checkIn,...(checkIn&&q.checkOut<=checkIn?{checkOut:shift(checkIn,1)}:{})})}}/></label>
    <label>退房<input required type="date" value={q.checkOut} min={q.checkIn?shift(q.checkIn,1):today()} max={q.checkIn?shift(q.checkIn,30):undefined} onChange={e=>change({checkOut:e.target.value})}/></label>
    <label>入住人数<PillSelect label="入住人数" value={String(q.adults)} onChange={v=>change({adults:Number(v)})}>{[1,2,3,4].map(n=><option value={n} key={n}>{n} 人 1 间</option>)}</PillSelect></label>
    <label>距场馆直线<PillSelect label="距场馆直线距离" value={String(q.radius)} onChange={v=>change({radius:Number(v)})}>{[1,3,5,10,20].map(n=><option key={n} value={n}>{n} km 内</option>)}</PillSelect></label>
    <button disabled={busy&&!dirty} className="primary"><RotateCw size={17} className={busy&&!dirty?'spin':''}/>{dirty?'查询房价':busy?'查询中':'刷新房价'}</button>
    <div className="criteria-extra"><label className="check"><input type="checkbox" checked={q.refundable} onChange={e=>change({refundable:e.target.checked})}/>仅看已标明可免费取消</label>
     <PillSelect label="住客评分" value={String(q.score||0)} onChange={v=>change({score:Number(v)})}><option value="0">评分不限</option>{[7,8,9].map(v=><option value={v} key={v}>{v} 分及以上</option>)}</PillSelect>
     <span>{q.refundable?'OBO Travel 初始结果不含已核验的退订条款。取消筛选后可逐房核验。':'设置评分后将排除未披露评分的酒店'}</span></div>
   </form>
   {error&&<p className="warning">{error}</p>}
   {dirty&&!error&&<p className="hint">{noCheck(f)?'平台只支持明天及以后的入住日期，请调整后查询。':'入住条件已更改，请重新查询。'}</p>}
   {!dirty&&busy&&<div className="empty"><LoaderCircle className="spin"/><h3>正在查询 {q.radius} km 内的酒店</h3><p>正在核对 {nights(q)} 晚总价与可订房型，通常需要 5–20 秒。</p></div>}
   {!dirty&&!busy&&data&&<>
    {data.error&&<p className="warning">{data.error}{quote?'。下方为上次成功报价，暂不触发到价提醒。':''}</p>}
    {followed&&initial&&ids(q)===ids(initial)&&<div className="v3-note">
      <b>{followed.name} · 目标 {money(followed.target)}/晚</b>
      <small>{followed.rule.terms}</small>
      <small>{!lowest?pinned?.startsWith('manual:')?'请手动核对你的酒店和房型。':'本轮未覆盖目标，不代表已售罄。':(pinned?'已将该酒店置顶。':'周边候选。')+sourceName(lowest.source)+' · '+money(lowest.nightly)+'/晚，'+(lowest.nightly<=followed.target?'达到预算，':'高于预算，')+'请核对条款与税费。'}</small>
    </div>}
    {hotels.length>0&&!data.error&&<MarketPanel key={vendor+'|'+budget} hotels={hotels} q={q}/>}
    <Transport f={f} q={q} hotels={hotels}/>
    <div className="stay-bar">
     <strong>{quote?hotels.length+' 条报价':'房价监控'}</strong>
     {all.length>0&&<PillSelect label="酒店排序" value={order} onChange={sort}><option>距离优先</option><option>价格由低到高</option><option>高分优先</option></PillSelect>}
     {all.length>0&&<button className="outline" onClick={()=>{show(!map);if(!map)requestAnimationFrame(()=>document.querySelector('dialog .staymap')?.scrollIntoView({block:'center',behavior:'smooth'}))}}>{map?<List size={16}/>:<MapIcon size={16}/>}{map?'列表':'酒店地图'}</button>}
     <button className="outline accent" onClick={()=>follow(null)}><BellRing size={16}/>{existing(null)?'查看周边追价':'追踪周边低价'}</button>
    </div>
    {all.length>0&&<div className="refine">
     <PillSelect value={vendor} label="最低价渠道" onChange={pick}><option value="">全部最低价渠道</option>{vendors.map(v=><option key={v}>{v}</option>)}</PillSelect>
     <label>¥ <input type="number" min="1" placeholder="每晚预算" value={budget} onChange={e=>cap(e.target.value)}/></label>
     {(budget||vendor)&&<button className="quiet" onClick={()=>{cap('');pick('')}}>清空</button>}<small>仅筛选当前列表，不改变监控条件</small>
    </div>}
    <div className="fine">{[...new Set(all.map(h=>sourceName(h.source)))].join('、')}{quote&&<> · {stamp(quote.at)} 北京时间{quote.cached?' · 含缓存价':''}{quote.partial?' · 部分报价':''}</>} · 同一家酒店可能有多个来源，均为场馆直线距离</div>
    {!!quote?.missing?.length&&<small>{quote.missing.join('、')} 暂未返回可核验结果</small>}
    {map&&hotels.length>0&&<StayMap hotels={hotels.map(h=>({...h,id:offerKey(h)}))} f={f} radius={q.radius} select={choosePin}/>}
    {f.id==='superparty-hainan'&&<p className="warning">当前坐标仅定位至棋子湾一带，请在订房前核实入口。</p>}
    {!hotels.length&&<div className="empty"><BedDouble/><h3>暂无可核验的报价</h3><p>可尝试扩大半径，修改入住日期或调整退订条件。</p></div>}
    {hotels.map(h=><article key={offerKey(h)} id={'hotel-'+offerKey(h)} className={'hotel '+(focus===offerKey(h)||pinned===h.id?'focus-room':'')}>
     <div className="room-pic"><BedDouble size={28}/>{h.image&&<img alt="" loading="lazy" referrerPolicy="no-referrer" src={h.image} onError={e=>{e.currentTarget.hidden=true}}/>}</div>
     <div className="room-copy"><h3>{h.name}</h3><small>{details(h)}</small><small className="supplier">{sourceName(h.source)}{h.advertiser?' · '+h.advertiser:''} · {stamp(h.at||quote!.at)}</small>{(h.room||h.board)&&<small>{[h.room,h.board].filter(Boolean).join(' · ')}</small>}
      <button onClick={()=>follow(h)} className="text-button">{existing(h)?<Check size={16}/>:<Bell size={16}/>}{existing(h)?'已追踪 · 添加方案':'追踪这家'}</button>{routeLink(h,f)}<Offers h={h} q={q}/>
     </div>
     <div className="room-price"><b>{money(h.total)}</b><small>共 {nights(q)} 晚 · 均价 {money(h.nightly)}</small>{h.url&&<a className="outline" target="_blank" rel="noreferrer" href={h.url}>核对报价</a>}</div>
     {h.source==='OBO'&&<RoomOffers h={h} q={q}/>}
    </article>)}
    <div className="fine footnote">以预订页房型、税费及最终支付金额为准。普通报价仅在本次查价中展示，最长 30 分钟。{(quote?.link||data.link)&&<a target="_blank" rel="noreferrer" href={quote?.link||data.link}>查看平台结果</a>}</div>
   </>}
  </div>}
 </Modal>
}
