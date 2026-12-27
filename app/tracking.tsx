"use client"
import "./radar.css"
import {useState,type FormEvent} from 'react'
import {AlarmClock,Bell,BellRing,ChevronLeft,CheckCheck,Clock3,ChartNoAxesCombined,ChevronRight,ArrowDownRight,Plus,ReceiptText,Trash2,ScanSearch,NotebookPen,Hotel as Building} from 'lucide-react'
import {type Festival,type Query,type Hotel,type Watch,type Rule,roomKey,sourceName,labels,offset,nights,closed,today,hit,stale,variation,saving,defaultQuery,shift} from '@/lib/radar'
import {findEvent,events,photo} from '@/lib/events'
import {type Actions,money,stamp,Modal,PillSelect,span} from './ui'
import {deadlineCalendar} from '@/lib/deadline'
import './tracking.css'

export const choice=(q:Query)=>q.checkIn+' 至 '+q.checkOut+' · '+nights(q)+' 晚 · '+q.adults+' 人 1 间 · '+q.radius+' km'+(q.score?' · ≥ '+q.score+' 分':'')+(q.refundable?' · 可免费取消':'')
const localEnd=(w:Watch)=>w.rule.ends?.slice(0,16).replace('T',' ')
const priceInput=(title:string,value:string,set:(s:string)=>void,zero=false)=><label>{title}<span className="v3-money"><span>¥</span><input type="number" step="0.01" min={zero?0:0.01} max={30000000} required value={value} onChange={e=>set(e.target.value)} placeholder="填写金额" inputMode="decimal"/></span></label>
const limitInput=(value:string,set:(s:string)=>void)=><label>波动达到多少提醒<span className="v3-money"><input required type="number" min="0.01" max="100" step="0.01" value={value} onChange={e=>set(e.target.value)}/>%</span></label>
type FormProps={a:Actions,q:Query,f:Festival,h?:Hotel|null,booked?:boolean,manual?:boolean,done:()=>void,cancel:()=>void,children?:React.ReactNode}
export function PlanForm({a,q,f,h,booked,manual,done,cancel,children}:FormProps){
 const [mode,pick]=useState<Rule['mode']>(booked?'booked':h?'hotel':'area'),[code,write]=useState(''),[terms,setTerms]=useState(''),[target,setTarget]=useState(''),[limit,setLimit]=useState('10')
 const [original,setOrig]=useState(''),[end,setEnd]=useState(''),[cost,setCost]=useState('0'),[busy,wait]=useState(false),[error,warn]=useState('')
 const strict=mode==='room'||mode==='booked',paid=mode==='booked'
 const modes:Rule['mode'][]=h?['hotel','room','booked']:manual?['area','room','booked']:['area']
 const auto=!!a.profile.feed&&(mode==='area'||h?.source==='授权源')
 const sig=h?.source==='授权源'?roomKey(h):''
 const name=h?.source==='授权源'?h.name:code
 const description=sig&&h?[h.room,h.bed,h.board,h.payment,h.refund?'可取消至 '+stamp(h.deadline!):'不可退',h.penalty,h.advertiser].filter(Boolean).join(' · '):terms
 async function save(e:FormEvent){
  e.preventDefault()
  if(busy)return
  warn('');wait(true)
  const rule:Rule={mode,limit:Number(limit),original:Number(original),ends:paid?end+':00'+offset(f):'',cost:Number(cost),terms:strict?description:'',signature:sig}
  const amount=Number(target)
  const ok=await a.mutate({action:'watch',q,hotelId:h?.id||'',target:amount,rule,name},auto?'已保存自动追价':'已保存到酒店雷达',warn)
  wait(false);if(ok)done()
 }
 return <div className="v3-form">
  <button type="button" className="quiet" onClick={cancel}><ChevronLeft size={17}/>返回</button>
  <h2>{paid?'已订酒店追价':'设置追价'}</h2>
  <div className="v3-ticket"><img src={photo(f)} alt=""/><div><b>{f.name}</b><small>{choice(q)}</small></div></div>
  {h&&<p className="v3-chosen"><Building size={17}/>{h.name} · {sourceName(h.source)}</p>}
  {children}
  {modes.length>1&&<div className="v3-toggle">{modes.map(m=><button type="button" key={m} className={mode===m?'selected':''} onClick={()=>{pick(m);warn('')}}>{labels[m]}</button>)}</div>}
  <form onSubmit={save}>
   {mode!=='area'&&!sig&&<label>酒店备注<input required maxLength={65} type="text" value={code} placeholder="给这条追价起个名字" onChange={e=>write(e.target.value)}/></label>}
   {strict&&(sig?<p className="hint">{description}</p>:<label>要核对的房型及条款<input type="text" required value={terms} maxLength={150} onChange={e=>setTerms(e.target.value)} placeholder="如 双床 · 双早 · 含税 · 入住前一天可退"/></label>)}
   {paid&&<>
    <div className="v3-fields">{priceInput('原订单含税总价',original,setOrig)}{priceInput('退改及新增交通费',cost,setCost,true)}</div>
    <label>免费取消截止 · {f.city}当地时间<input type="datetime-local" value={end} max={q.checkIn+'T23:59'} required onChange={e=>setEnd(e.target.value)}/></label>
    <small>原单在免费取消期限内可继续比价，截止前 24 小时内会显示站内提醒。不会代你退订。</small>
   </>}
   <div className="v3-fields">{priceInput('每晚目标价',target,setTarget)}{strict?limitInput(limit,setLimit):<div className="v3-sum"><small>{nights(q)} 晚目标总价</small><b>{Number(target)>0?money(Number(target)*nights(q)):'—'}</b></div>}</div>
   <div className="v3-note"><b>{auto?'授权源自动复查':'按需查价 · 个人记录'}</b>
    <small>{auto?'每 6 小时尝试查询一次。只有满足已选条件的授权报价会进入历史。':'保存查询条件和你的备注。之后可一键重新查价，用自己核实的记录比较并触发提醒。当前渠道不提供后台追价。'}</small>
    {mode==='area'&&<small>周边新出现的预算内选项会单独提示，酒店变化不计为原酒店降价。</small>}</div>
   {error&&<p role="alert" className="warning">{error}</p>}
   <button disabled={busy} className="primary full"><Bell size={17}/>{busy?'保存中…':'保存追价'}</button>
  </form>
 </div>
}

export function Inbox({a,monitor}:{a:Actions,monitor:()=>void}){
 const list=a.profile.notices||[],ids=list.filter(n=>!n.seen).map(n=>n.id)
 return <div className="v3-inbox">
  {ids.length>0&&<button className="text-button" onClick={()=>a.mutate({action:'read',ids},'已标记为已读')}><CheckCheck size={16}/>全部已读 · {ids.length}</button>}
  {list.length?list.map(n=>{
   const w=a.profile.watches.find(w=>w.id===n.watchId)
   return <button className={'msg '+(!n.seen?'unread':'')} key={n.id} onClick={()=>{if(!n.seen)a.mutate({action:'read',ids:[n.id]},'已读');if(w&&!closed(w)&&!n.id.endsWith('#deadline'))a.hotels(findEvent(w.q.event),w.q,w.id);else monitor()}}><b>{n.kind}</b><small>{w?.name} · {stamp(n.created)}</small><p>{n.message}</p></button>
  }):<div className="empty"><Bell size={32}/><h3>暂时没有提醒</h3><p>这里会保留到价、同房波动和取消期限提醒。</p></div>}
  <button className="primary full" onClick={monitor}>查看酒店雷达</button>
 </div>
}

function Log({w,a,close,edit}:{w:Watch,a:Actions,close:()=>void,edit:boolean}){
 const [amount,setAmount]=useState(edit?String(w.target):''),[limit,setLimit]=useState(String(w.rule.limit)),[busy,wait]=useState(false),[ok,confirm]=useState(false),[label,name]=useState(''),[error,warn]=useState('')
 const paid=w.rule.mode==='booked',strict=paid||w.rule.mode==='room'
 const save=paid?saving(w.rule,Number(amount)):0
 return <Modal label={edit?'修改提醒条件':'记录已核实价格'} close={close}><div className="pad v3-form">
  <h2>{edit?'修改提醒条件':'记录已核实价格'}</h2>
  <b>{w.name}</b><small>{choice(w.q)}</small>
  {w.rule.terms&&<p className="hint">{w.rule.terms}</p>}
  <form onSubmit={async e=>{
   e.preventDefault();warn('');wait(true)
   const success=await a.mutate(edit?{action:'target',target:Number(amount),rule:{limit:Number(limit)},id:w.id}:{action:'record',id:w.id,total:Number(amount),confirm:ok,name:label},edit?'提醒条件已更新':'个人价格已记录',warn)
   wait(false);if(success)close()
  }}>
   {edit?<div className="v3-fields">{priceInput('每晚目标价',amount,setAmount)}{strict&&limitInput(limit,setLimit)}</div>:<>
    {!w.hotelId&&<label>本次酒店备注<input type="text" maxLength={65} required value={label} onChange={e=>name(e.target.value)} placeholder="标记是哪一家酒店"/></label>}
    {priceInput(nights(w.q)+' 晚含税总价',amount,setAmount)}
    {Number(amount)>0&&<div className="v3-note"><strong>均价 {money(Number(amount)/nights(w.q))} / 晚</strong>
     {paid&&<small>原单 {money(w.rule.original)}，扣除额外费用 {money(w.rule.cost)}，{save>0?'预计净省 '+money(save):'暂无可节省金额'}。</small>}</div>}
    <label className="v3-accept"><input type="checkbox" checked={ok} required onChange={e=>confirm(e.target.checked)}/>我核对了{strict?'房型、床型、餐食、退订期限、支付条件和':''}入住信息及含税总价。</label>
    <small>只录入自己的订单或有权保存的报价。即时搜索结果不会复制到历史。</small>
   </>}
   {error&&<p role="alert" className="warning">{error}</p>}
   <button className="primary full" disabled={busy}>{edit?'保存修改':'保存个人记录'}</button>
  </form>
 </div></Modal>
}

function Tracked({w,a}:{w:Watch,a:Actions}){
 const [panel,set]=useState(''),[loading,wait]=useState(false)
 const f=findEvent(w.q.event),end=closed(w),rate=w.current,change=variation(w),paid=w.rule.mode==='booked'
 const reminder=paid?deadlineCalendar(w):''
 const net=paid&&rate?saving(w.rule,rate.total):0
 const status=end?(paid&&Date.parse(w.rule.ends)>Date.now()?'仅提醒截止':'已结束'):w.reason?'等待核实':rate&&stale(w)?'上次记录':hit(w)?'已达标':w.automatic?'自动追价':'手动复查'
 const history=w.history.slice(-30),showPrice=!!rate&&!end&&!stale(w)
 return <article className="watch-box v3-watch">
  <div className="watch-line"><img src={photo(f)} alt=""/><div><strong>{f.name}</strong><small>{labels[w.rule.mode]} · {f.city}</small></div><span className={showPrice&&hit(w)?'status success':'status'}>{status}</span></div>
  <h3>{w.name}</h3><small>{choice(w.q)}</small>
  {w.rule.terms&&<p className="v3-terms">{w.rule.terms}</p>}
  {paid&&<div className="v3-original"><b>原单 {money(w.rule.original)}</b><small>额外费用 {money(w.rule.cost)}</small><small><Clock3 size={14}/> {localEnd(w)} 当地时间截止</small>
    {reminder&&<a className="v3-calendar" href={'data:text/calendar;charset=utf-8,'+encodeURIComponent(reminder)} download="RaveAtlas-取消提醒.ics"><AlarmClock size={15}/>下载日历提醒</a>}
    {net>0&&showPrice&&<strong><ArrowDownRight size={18}/>按本次记录净省 {money(net)}</strong>}</div>}
  <div className="stats"><div><small>{w.automatic?'上次报价':'个人记录'} / 晚</small><strong>{rate?money(rate.nightly):'—'}</strong></div><div><small>{nights(w.q)} 晚总价</small><strong>{rate?money(rate.total):'—'}</strong></div><div><small>目标 / 晚</small><strong>{money(w.target)}</strong></div></div>
  <div className="fine">{w.reason||(!w.checked?'待首次核对':stamp(w.checked)+' · '+(w.automatic?'授权源':'本人填写'))}{change!=null&&showPrice?' · 同条件 '+(change>0?'+':'')+Number(change.toFixed(2))+'%':''}</div>
  {w.automatic&&!end&&w.checked>0&&<small>预计下次检查 {stamp(w.checked+6*3600000)} 前后</small>}
  {!end&&<div className="v3-cta">
   <button className="primary" onClick={()=>a.hotels(f,w.q,w.id)}><ScanSearch size={17}/>重新查价</button>
   {w.automatic?<button disabled={loading} className="outline" onClick={async()=>{wait(true);await a.mutate({action:'check',id:w.id},'已复查');wait(false)}}>刷新记录</button>:<button className="outline" onClick={()=>set('record')}><NotebookPen size={16}/>记一笔</button>}
  </div>}
  <div className="watch-tools">
   <button className="quiet" onClick={()=>set(panel==='trend'?'':'trend')}><ChartNoAxesCombined size={16}/>历史 · {history.length}</button>
   {!end&&<button className="quiet" onClick={()=>set('edit')}>修改目标</button>}
   <button className="quiet" aria-label={'删除追价 '+w.name} onClick={()=>set('delete')}><Trash2 size={16}/></button>
  </div>
  {panel==='trend'&&<div className="trend">{history.length?<><b>近 {history.length} 次 · 最低均价 {money(Math.min(...history.map(p=>p.nightly)))}</b>
   {history.length>1&&<svg viewBox="0 0 320 68" width="100%" height="82" aria-label="每晚均价历史"><polyline fill="none" stroke="currentColor" strokeWidth={2.2} points={history.map((p,i)=>{
    const values=history.map(r=>r.nightly),lo=Math.min(...values),hi=Math.max(...values)
    return [5+310*i/(history.length-1),hi===lo?34:60-52*(p.nightly-lo)/(hi-lo)].join(',')
   }).join(' ')}/></svg>}
   {[...history].reverse().map(p=><div className="point" key={p.at+'-'+p.total}><small>{stamp(p.at)} · {p.hotel}</small><b>{money(p.nightly)}</b></div>)}</>:<small>尚无已核实记录</small>}</div>}
  {['edit','record'].includes(panel)&&<Log a={a} w={w} close={()=>set('')} edit={panel==='edit'}/>}
  {panel==='delete'&&<Modal label="删除追价" close={()=>set('')}><div className="pad"><h2>移除「{w.name}」？</h2><p>这条追价的历史和提醒会一起删除。</p><div className="endrow"><button className="outline" onClick={()=>set('')}>保留</button><button className="primary" onClick={()=>a.mutate({action:'delete',id:w.id},'已移除')}>确认移除</button></div></div></Modal>}
 </article>
}

function Wizard({a,booked,close}:{a:Actions,booked:boolean,close:()=>void}){
 const list=events.filter(f=>f.start>today()).sort((x,y)=>x.start.localeCompare(y.start))
 const [event,setEvent]=useState<Festival|null>(null),[q,set]=useState<Query|null>(null)
 if(!event||!q)return <Modal label="选一场演出" close={close}><div className="pad"><h2>选一场演出</h2><p className="muted">{booked?'为已有订单设置追价与免费取消提醒':'保存周边范围或你想住的房型'}</p>
  <div className="results">{list.map(f=><button key={f.id} className="result" onClick={()=>{setEvent(f);set(defaultQuery(f))}}><img src={photo(f)} alt=""/><span><strong>{f.name}</strong><small>{f.city} · {span(f)}</small></span><ChevronRight size={16}/></button>)}</div></div></Modal>
 return <Modal label="设置追价" close={close}><div className="pad">
  <PlanForm {...{a,q,f:event,manual:true,booked,done:close,cancel:()=>setEvent(null)}}>
  <details className="v3-dates"><summary>调整入住日期、人数和距离</summary>
   <div className="v3-fields">
    <label>入住<input type="date" required value={q.checkIn} min={shift(today(),1)} onChange={e=>{const d=e.target.value;if(d)set({...q,checkIn:d,checkOut:d>=q.checkOut?shift(d,1):q.checkOut})}}/></label>
    <label>退房<input type="date" required value={q.checkOut} min={shift(q.checkIn,1)} onChange={e=>{if(e.target.value>q.checkIn)set({...q,checkOut:e.target.value})}}/></label>
    <PillSelect label="入住人数" value={String(q.adults)} onChange={s=>set({...q,adults:+s})}>{[1,2,3,4].map(n=><option key={n} value={n}>{n} 人 1 间</option>)}</PillSelect>
    <PillSelect label="范围" value={String(q.radius)} onChange={s=>set({...q,radius:+s})}>{[1,3,5,10,20].map(n=><option key={n} value={n}>{n} km 内</option>)}</PillSelect>
   </div>
  </details>
  </PlanForm>
 </div></Modal>
}

export function Monitor({a,discover}:{a:Actions,discover:()=>void}){
 const [add,set]=useState(''),[filter,choose]=useState(0)
 const watches=a.profile.watches,ongoing=watches.filter(w=>!closed(w)),booked=watches.filter(w=>w.rule.mode==='booked'&&Date.parse(w.rule.ends)>Date.now())
 const groups=[watches,ongoing,booked,watches.filter(w=>closed(w))]
 const {feed,run}=a.profile,delayed=run&&Date.now()-run.finished>7*3600000
 return <section className="wrap inner monitoring radar3">
  <div className="section-line"><div><span className="micro-title">HOTEL RADAR</span><h1>酒店雷达</h1></div><button className="primary" onClick={()=>set('new')}><Plus size={18}/>新增追价</button></div>
  <div className="radar-strip">
   <div><span><BellRing size={16}/>追踪中</span><b>{ongoing.length}</b></div>
   <div><span><ReceiptText size={16}/>已订追价</span><b>{booked.length}</b></div>
   <div><span><AlarmClock size={16}/>临近截止</span><b>{booked.filter(w=>Date.parse(w.rule.ends)-Date.now()<=86400000).length}</b></div>
   <aside><strong>{feed?'授权源已配置':'按需查价 · 个人记录'}</strong><small>{feed?'仅授权报价支持定时复查。':'未连接允许长期存价的渠道。可查即时价格，记录自己的订单和取消期限。'}</small>
    <small>{run?'后台检查 '+stamp(run.finished)+(delayed?' · 已延迟':run.failed?' · '+run.failed+' 组异常':run.attempts?' · '+run.attempts+' 组查价':' · 已检查取消期限'):'后台检查待验证'}</small></aside>
  </div>
  {watches.length>0&&<div className="radar-tabs">{['全部','追踪中','已订','已结束'].map((t,i)=><button key={i} aria-pressed={filter===i} onClick={()=>choose(i)}>{t} {groups[i].length}</button>)}<button className="text-button" onClick={()=>set('booked')}><Plus size={15}/>已有订单</button></div>}
  {!watches.length?<div className="radar-intro">{[
    ['找周边酒店','先看演出附近的房价、散场交通和人均花费。','打开电音地图',ScanSearch,discover],
    ['盯住目标价','按距离和预算找低价，或单独追踪想住的房型。','设置追价',ChartNoAxesCombined,()=>set('new')],
    ['已经订好了','填写原单总价和免费取消期限，复核换订能省多少。','添加已订酒店',ReceiptText,()=>set('booked')]
   ].map(([title,desc,cta,I,fn])=>{const Icon=I as typeof ScanSearch;return <button key={String(title)} onClick={fn as ()=>void}><Icon size={25}/><b>{String(title)}</b><p>{String(desc)}</p><span>{String(cta)}<ChevronRight size={16}/></span></button>})}</div>
  :groups[filter].length?<div className="watch-grid">{groups[filter].map(w=><Tracked key={w.id} a={a} w={w}/>)}</div>:<p className="empty">这个分类暂时没有记录</p>}
  {add&&<Wizard a={a} booked={add==='booked'} close={()=>{set('');choose(0)}}/>}
 </section>
}
