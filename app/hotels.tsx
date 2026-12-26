"use client"
import {useEffect,useState,useRef} from 'react'
import {BellRing,Bell,MapPin,BedDouble,Check,RotateCw,Trash2,ChartNoAxesCombined,ChevronLeft,CalendarDays,Clock3,LoaderCircle,X} from 'lucide-react'
import {type Festival,type Hotel,type Query,type Quote,type Watch,defaultQuery,match,nights,parseQuery,hit,stale,shift,today,channel,parseQuery as normalize,variation} from '@/lib/radar'
import {events,findEvent,photo,place,mapUrl} from '@/lib/events'
import {type Actions,api,queryHotels,Modal,PillSelect,span,short,money,stamp} from './ui'

import {StayMap} from './staymap'
import {Map as MapIcon, List, CircleHelp} from 'lucide-react'
import {MarketPanel, Offers, routeLink} from './market'
const choice=(q:Query)=>q.checkIn+' 至 '+q.checkOut+' · '+nights(q)+' 晚 · '+q.adults+' 人 1 间 · '+q.radius+' km'+(q.score?' · 评分 ≥ '+q.score:'')+(q.refundable?' · 可免费取消':'')
const ids=(q:Query)=>JSON.stringify({...q,score:q.score||0})
type ResponseData={quote:Quote|null,error:string|null,link?:string}
const noCheck=(f:Festival)=>f.start<=today()
function Target({f,q,h,a,cancel,done,prior}:{f:Festival,q:Query,h:Hotel|null,a:Actions,cancel:()=>void,done:()=>void,prior?:Watch}){
 const [value,set]=useState(prior?String(prior.target):''),[busy,wait]=useState(false),[error,warn]=useState('')
 const price=Number(value)
 return <div className="pad target">
  <button className="quiet" onClick={cancel}><ChevronLeft size={17}/>返回</button>
  <h2>{prior?'修改目标价':'设置房价监控'}</h2>
  <div className="summary"><b>{prior?.name||h?.name||f.city+' · 周边最低价'}</b><p>{f.name}　{f.venue}</p><small>{choice(q)}</small>
   {h&&<p className="price-note">本次报价 {money(h.total)}，平均每晚 {money(h.nightly)}</p>}</div>
  <form onSubmit={async e=>{e.preventDefault();wait(true);const ok=await a.mutate(prior?{action:'target',id:prior.id,target:price}:{action:'watch',q,hotelId:h?.id||'',target:price},prior?'已更新目标价':'已加入酒店监控');wait(false);if(ok)done();else warn('未能保存，请检查当前条件或监控数量后重试。')}}>
   <label>每晚目标价（人民币）<span className="price-input">¥<input autoFocus required type="number" step="0.01" min="1" max="1000000" placeholder="输入你的预算" value={value} onChange={e=>set(e.target.value)}/><small>/ 晚</small></span></label>
   <small>低于或达到目标价，或均价波动 10% 及以上时会显示站内提醒。按相同入住条件比较{(prior?prior.hotelId:h)?'这家酒店':'此范围内酒店'}的可查最低价，房型可能变化。</small>
   {error&&<p className="warning">{error}</p>}
   <button className="primary full" disabled={busy}><Bell size={18}/>{prior?'保存目标价':'开启监控'}</button>
  </form>
 </div>
}
export function Hotels({a,f,initial,close,monitor}:{a:Actions,f:Festival,initial?:Query,close:()=>void,monitor:()=>void}){
 const [q,set]=useState<Query>(initial||defaultQuery(f)),[request,submit]=useState<Query|null>(initial&&initial.checkIn>today()?initial:noCheck(f)?null:defaultQuery(f))
 const [data,save]=useState<ResponseData|null>(null),[busy,wait]=useState(!!request),[order,sort]=useState('距离优先'),[error,warn]=useState('')
 const [map,show]=useState(false),[focus,locate]=useState(''),[budget,cap]=useState(''),[vendor,pick]=useState(''),[compare,more]=useState(false)
 const [track,edit]=useState<{h:Hotel|null;prior?:Watch}|null>(null)
 const seq=useRef(0)
 const dirty=!request||ids(request)!==ids(q)
 const quote=data?.quote,all=quote?.hotels||[],hotels=all.filter(h=>(!budget||h.nightly<=Number(budget))&&(!vendor||channel(h)===vendor)).sort((a,b)=>order==='价格由低到高'?a.total-b.total:order==='高分优先'?(b.rating||0)-(a.rating||0):a.km-b.km)
 const vendors=Array.from(new Set(all.map(channel)))
 function choosePin(id:string){locate(id);requestAnimationFrame(()=>document.getElementById('hotel-'+id)?.scrollIntoView({block:'center',behavior:'smooth'}))}
 async function load(input:Query,force=false){
  try{parseQuery(input)}catch(e){warn((e as Error).message);return}
  const n=++seq.current;pick('');cap('');locate('');wait(true);submit(input);save(null);warn('')
  try{const r=await queryHotels(input,()=>seq.current===n,force);if(seq.current===n){save(r);a.sync()}}catch{if(seq.current===n)warn('查询连接中断，请稍后再试')}finally{if(seq.current===n)wait(false)}
 }
 useEffect(()=>{if(request)load(request);return ()=>{seq.current++}},[])
 const existing=(h:Hotel|null)=>a.profile.watches.find(w=>w.hotelId===(h?.id||'')&&ids(w.q)===ids(q))
 function change(partial:Partial<Query>){set({...q,...partial});warn('');show(false)}
 function follow(h:Hotel|null){const prior=existing(h);edit({h,prior});requestAnimationFrame(()=>document.querySelector('dialog[open]')?.scrollTo(0,0))}
 const details=(h:Hotel)=>[h.rating?h.rating+'/10':'',h.stars?h.stars+' 星':'','约 '+h.km.toFixed(2)+' km',h.refund===null?'退订待确认':h.refund?'可免费取消':'不可免费取消',h.included===null?'税费待确认':h.included?'含税费':'另收税费'].filter(Boolean).join(' · ')
 return <Modal label="周边酒店" close={close} wide={!track}>
  {track?<Target a={a} f={f} q={q} h={track.h} prior={track.prior} cancel={()=>edit(null)} done={monitor}/>:<div className="pad hotels">
   <h2>周边酒店</h2>
   <div className="stay-head"><b>{f.name}</b> <a href={mapUrl(f)} target="_blank" rel="noreferrer"><MapPin size={16}/>{f.venue}</a></div>
   <form className="criteria" onSubmit={e=>{e.preventDefault();load(q,!dirty)}}>
    <label>入住<input required type="date" value={q.checkIn} min={shift(today(),1)} max={shift(today(),400)} onChange={e=>{const checkIn=e.target.value;change({checkIn,...(checkIn&&q.checkOut<=checkIn?{checkOut:shift(checkIn,1)}:{})})}}/></label>
    <label>退房<input required type="date" value={q.checkOut} min={q.checkIn?shift(q.checkIn,1):today()} max={q.checkIn?shift(q.checkIn,30):undefined} onChange={e=>change({checkOut:e.target.value})}/></label>
    <label>入住人数<PillSelect label="入住人数" value={String(q.adults)} onChange={v=>change({adults:Number(v)})}>{[1,2,3,4].map(n=><option value={n} key={n}>{n} 人 1 间</option>)}</PillSelect></label>
    <label>距场馆直线<PillSelect label="距场馆直线距离" value={String(q.radius)} onChange={v=>change({radius:Number(v)})}>{[1,3,5,10,20].map(n=><option key={n} value={n}>{n} km 内</option>)}</PillSelect></label>
    <button disabled={busy&&!dirty} className="primary"><RotateCw size={17} className={busy&&!dirty?'spin':''}/>{dirty?'查询房价':busy?'查询中':'刷新房价'}</button>
    <div className="criteria-extra"><label className="check"><input type="checkbox" checked={q.refundable} onChange={e=>change({refundable:e.target.checked})}/>仅看可免费取消</label>
     <PillSelect label="住客评分" value={String(q.score||0)} onChange={v=>change({score:Number(v)})}><option value="0">评分不限</option>{[7,8,9].map(v=><option value={v} key={v}>{v} 分及以上</option>)}</PillSelect>
     <span>设置评分后将排除未披露评分的酒店</span></div>
   </form>
   {error&&<p className="warning">{error}</p>}
   {dirty&&!error&&<p className="hint">{noCheck(f)?'平台只支持明天及以后的入住日期，请调整后查询。':'入住条件已更改，请重新查询。'}</p>}
   {!dirty&&busy&&<div className="empty"><LoaderCircle className="spin"/><h3>正在查询 {q.radius} km 内的酒店</h3><p>正在核对 {nights(q)} 晚总价与可订房型，通常需要 5–20 秒。</p></div>}
   {!dirty&&!busy&&data&&<>
    {data.error&&<p className="warning">{data.error}{quote?'。下方为上次成功报价，暂不触发到价提醒。':''}</p>}
    {all.length>0&&!data.error&&<MarketPanel hotels={all} q={q} market={ids(q)===ids(defaultQuery(f))?a.profile.prices?.[f.id]:undefined}/>}
    <div className="stay-bar">
     <strong>{quote?hotels.length+' 条报价':'房价监控'}</strong>
     {all.length>0&&<PillSelect label="酒店排序" value={order} onChange={sort}><option>距离优先</option><option>价格由低到高</option><option>高分优先</option></PillSelect>}
     {all.length>0&&<button className="outline" onClick={()=>{show(!map);if(!map)requestAnimationFrame(()=>document.querySelector('dialog .staymap')?.scrollIntoView({block:'center',behavior:'smooth'}))}}>{map?<List size={16}/>:<MapIcon size={16}/>}{map?'列表':'酒店地图'}</button>}
     <button className="outline accent" onClick={()=>follow(null)}><BellRing size={16}/>{existing(null)?'已监控周边':'监控周边最低价'}</button>
    </div>
    {all.length>0&&<div className="refine">
     <PillSelect value={vendor} label="最低价渠道" onChange={pick}><option value="">全部最低价渠道</option>{vendors.map(v=><option key={v}>{v}</option>)}</PillSelect>
     <label>¥ <input type="number" min="1" placeholder="每晚预算" value={budget} onChange={e=>cap(e.target.value)}/></label>
     {(budget||vendor)&&<button className="quiet" onClick={()=>{cap('');pick('')}}>清空</button>}<small>仅筛选当前列表，不改变监控条件</small>
    </div>}
    <div className="fine">{[...new Set(all.map(h=>h.source||'OBO'))].join('、')}{quote&&<> · {stamp(quote.at)} 北京时间{quote.cached?' · 含缓存价':''}{quote.partial?' · 部分报价':''}</>} · 同一家酒店可能有多个来源，均为场馆直线距离</div>
    {!!quote?.missing?.length&&<small>{quote.missing.join('、')} 暂未返回可核验结果</small>}
    {map&&hotels.length>0&&<StayMap hotels={hotels} f={f} radius={q.radius} select={choosePin}/>}
    {f.id==='superparty-hainan'&&<p className="warning">当前坐标仅定位至棋子湾一带，请在订房前核实入口。</p>}
    {!hotels.length&&<div className="empty"><BedDouble/><h3>暂无可核验的报价</h3><p>可尝试扩大半径，修改入住日期或调整退订条件。</p></div>}
    {hotels.map(h=><article key={h.id} id={'hotel-'+h.id} className={'hotel '+(focus===h.id?'focus-room':'')}>
     <div className="room-pic"><BedDouble size={28}/>{h.image&&<img alt="" loading="lazy" referrerPolicy="no-referrer" src={h.image} onError={e=>{e.currentTarget.hidden=true}}/>}</div>
     <div className="room-copy"><h3>{h.name}</h3><small>{details(h)}</small><small className="supplier">{channel(h)}{h.source==='trivago'?' · via trivago':''} · {stamp(h.at||quote!.at)}</small>{(h.room||h.board)&&<small>{[h.room,h.board].filter(Boolean).join(' · ')}</small>}
      <button onClick={()=>follow(h)} className="text-button">{existing(h)?<Check size={16}/>:<Bell size={16}/>}{existing(h)?'已监控 · 修改':'监控这家'}</button>{routeLink(h,f)}<Offers h={h} q={q}/>
     </div>
     <div className="room-price"><b>{money(h.total)}</b><small>共 {nights(q)} 晚 · 均价 {money(h.nightly)}</small>{h.url&&<a className="outline" target="_blank" rel="noreferrer" href={h.url}>核对报价</a>}</div>
    </article>)}
    <div className="fine footnote">以预订页房型、税费及最终支付金额为准。相同查询缓存 15 分钟，手动刷新最短间隔 1 分钟。{(quote?.link||data.link)&&<a target="_blank" rel="noreferrer" href={quote?.link||data.link}>查看平台结果</a>}</div>
   </>}
  </div>}
 </Modal>
}
function Trend({w}:{w:Watch}){
 const data=w.history.slice(-30)
 if(!data.length)return <p className="muted">尚无可用报价。</p>
 const lo=Math.min(...data.map(p=>p.nightly)),hi=Math.max(...data.map(p=>p.nightly))
 const coords=data.map((p,i)=>[8+304*i/Math.max(1,data.length-1),hi===lo?38:66-56*(p.nightly-lo)/(hi-lo)])
 return <div className="trend"><div><b>每晚均价走势</b><small>最近 {data.length} 次报价 · 最低 {money(lo)}</small></div>
 {data.length>1&&<svg viewBox="0 0 320 76" width="100%" height="100" aria-label="每晚均价走势"><polyline fill="none" stroke="currentColor" strokeWidth="2" points={coords.map(p=>p.join(',')).join(' ')}/>{coords.map(([x,y],i)=><circle key={i} cx={x} cy={y} r="3" fill="currentColor"><title>{stamp(data[i].at)} · {money(data[i].nightly)}</title></circle>)}</svg>}
 {[...data].reverse().map(p=><div className="point" key={p.at}><span>{stamp(p.at)}　{p.hotel}</span><b>{money(p.nightly)}</b></div>)}
 {data.length===1&&<small>取得下一次不同时间的报价后将生成折线。</small>}</div>
}
function RecordCard({w,a}:{w:Watch,a:Actions}){
 const [panel,set]=useState(''),[busy,wait]=useState(false)
 const f=findEvent(w.q.event),h=w.current,expired=w.q.checkIn<=today()
 const status=expired?'已结束':w.error?'查询异常':!h?'暂无报价':stale(w)?'报价待刷新':hit(w)?'已达目标':'监控中'
 async function refresh(){wait(true);try{const r=await api<ResponseData>({action:'search',q:w.q,force:true});await a.sync();a.notify(r.error||'已核对最新可用报价')}catch{a.notify('刷新失败，请稍后再试')}finally{wait(false)}}
 return <article className="watch-box"><div className="watch-line"><img src={photo(f)} alt=""/><div><strong>{f.name} · {f.city}</strong><small>{choice(w.q)}</small></div><span className={hit(w)?'status success':'status'}>{status}</span></div>
  <h3>{w.name}</h3>
  {h&&!w.hotelId&&<p className="muted">{h.name} · 约 {h.km.toFixed(2)} km</p>}
  <div className="stats"><div><small>{w.error||expired||stale(w)?'上次总价':'可查总价'}</small><strong>{h?money(h.total):'—'}</strong></div>
  <div><small>每晚均价</small><strong className={hit(w)?'accent':''}>{h?money(h.nightly):'—'}</strong></div><div><small>目标价 / 晚</small><strong>{money(w.target)}</strong></div></div>
  <div className="fine">{w.at?(h?channel(h):'报价')+' · '+stamp(w.at)+' 北京时间'+(w.partial?' · 部分报价':''):'等待首次报价'}{w.error?' · '+w.error:''}</div>
  {variation(w)!=null&&<p className="variation">较前次均价 {variation(w)!>0?'+':''}{variation(w)}% · 最低报价可能对应不同房型</p>}<div className="watch-tools">
  <button className="quiet" onClick={()=>set(panel==='走势'?'':'走势')}><ChartNoAxesCombined size={17}/>走势</button>
  {!expired&&<><button className="quiet" onClick={()=>set('目标价')}>修改目标价</button><button aria-label="更新报价" className="quiet" disabled={busy} onClick={refresh}><RotateCw className={busy?'spin':''} size={17}/></button></>}
  <button className="quiet" aria-label="删除监控" onClick={()=>set('删除')}><Trash2 size={17}/></button>
  {!expired&&<button className="outline" onClick={()=>a.hotels(f,w.q)}>查看酒店</button>}</div>
  {panel==='走势'&&<Trend w={w}/>}
  {panel==='目标价'&&<Modal label="修改目标价" close={()=>set('')}><Target a={a} f={f} q={w.q} h={h} prior={w} cancel={()=>set('')} done={()=>set('')}/></Modal>}
  {panel==='删除'&&<Modal label="删除监控" close={()=>set('')}><div className="pad"><h2>删除这条监控？</h2><p className="copy">{w.name} 的监控与历史报价会一同删除。</p><div className="endrow"><button className="outline" onClick={()=>set('')}>取消</button><button className="primary" onClick={()=>a.mutate({action:'delete',id:w.id},'已删除监控')}>确认删除</button></div></div></Modal>}
 </article>
}
export function Monitor({a,discover}:{a:Actions,discover:()=>void}){
 const [add,set]=useState(false),watches=a.profile.watches
 const spot=a.profile.featured
 const featured=spot&&findEvent(spot.q.event)
 const sorted=events.filter(f=>f.start>today()).sort((a,b)=>a.start.localeCompare(b.start))
 return <section className="wrap inner monitoring">
  <div className="section-line"><h2 className="section-title"><i/>酒店雷达</h2><button className="primary" onClick={()=>set(true)}><Bell size={18}/>新增监控</button></div>
  <p className="copy">按演出日期和场馆距离追踪每晚均价。房型和税费可能变化，请在预订前核对。{watches.length?' 达标或均价波动 10% 及以上时，站内铃铛会显示提醒。':''}</p>
  {spot&&featured&&<section className="spot"><img alt="" src={photo(featured)}/><div className="spot-info"><small className="accent">焦点场次 · 周边房价</small><h3>{featured.name} · {featured.city}</h3><small>{choice(spot.q)}</small>
   {spot.h&&spot.at&&<p>{spot.h.name} · 约 {spot.h.km.toFixed(2)} km</p>}
   <div className="fine">{spot.error?spot.error+(spot.h?'，显示历史报价':''):spot.checked?(spot.h?'':'暂无可核实的报价'):'正在准备报价'}{spot.at&&'　'+(spot.h?channel(spot.h):'报价')+' · '+stamp(spot.at)+' 北京时间'+(spot.partial?' · 部分报价':'')}</div></div>
   <div className="spot-price">{spot.h&&<><strong>{money(spot.h.total)}</strong><small>每晚均价 {money(spot.h.nightly)}</small></>}<button className="outline" onClick={()=>a.hotels(featured,spot.q)}><BedDouble size={17}/>查看周边酒店</button></div></section>}
  <h3 className="my-watches">我的监控 · {watches.length}</h3>
  {!watches.length?<div className="empty monitor-intro"><ChartNoAxesCombined/><h3>从一场电音节开始监控</h3><p>选定酒店或周边范围，设置每晚目标价，在这里查看价格走势。</p><button className="outline" onClick={()=>set(true)}>选择电音节</button></div>:<div className="watch-grid">{watches.map(w=><RecordCard key={w.id} a={a} w={w}/>)}</div>}
  {add&&<Modal label="选择电音节" close={()=>set(false)}><div className="pad"><h2>选择电音节</h2><div className="results">{sorted.map(f=><button key={f.id} className="result" onClick={()=>{set(false);a.hotels(f)}}><img src={photo(f)} alt=""/><span><strong>{f.name}</strong><small>{f.city} · {span(f)}</small></span></button>)}</div></div></Modal>}
 </section>
}
