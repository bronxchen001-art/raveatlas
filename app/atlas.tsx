"use client"
import {useEffect,useRef,useState} from 'react'
import {Search,Heart,Bell,X,BedDouble,ChevronLeft,ChevronRight,CalendarDays,MapPin,SlidersHorizontal,AudioLines,CalendarPlus,Radio,Check,Compass,ChartNoAxesCombined,RotateCcw,CalendarCheck,ChevronDown} from 'lucide-react'
import {type Festival,type Profile,type Query,hit,shift} from '@/lib/radar'
import {events,stageIds,photo,place,mapUrl,findEvent} from '@/lib/events'
import {type Actions,api,Modal,PillSelect,Stay,Like,Venue,Card,span,saveICS,dateName,stamp,money} from './ui'
import {Hotels,Monitor} from './hotels'

const pages=['发现电音节','电音日历','酒店监控','我的收藏']
const icons=[Compass,CalendarDays,ChartNoAxesCombined,Heart]
const regions=['全部','中国内地','港澳台','日韩','东南亚','南亚']
function group(f:Festival){
 if(f.region==='中国内地')return regions[1]
 if(f.region.startsWith('中国'))return regions[2]
 if(['韩国','日本'].includes(f.region))return regions[3]
 return f.region==='印度'?regions[5]:regions[4]
}
const chosen=['edc-guangzhou','siam-songkran','ultra-japan','electric-bloom','storm-shenzhen','superparty-hainan','void-fest','psychedelic-taipei']
const rank=(f:Festival)=>chosen.includes(f.id)?chosen.indexOf(f.id):99
const byDate=(a:Festival,b:Festival)=>a.start.localeCompare(b.start)
const genres=[...new Set(events.flatMap(f=>f.genres))].sort()
const matches=(f:Festival,kw:string)=>[f.name,f.city,f.region,...f.genres,f.venue,group(f)].join(' ').toLowerCase().includes(kw.trim().toLowerCase())
function Brand(){return <span className="brand"><img src="/favicon.svg" alt=""/>RaveAtlas</span>}
function Section({children}:{children:React.ReactNode}){return <h2 className="section-title"><i aria-hidden="true"/>{children}</h2>}

function Hero({a,day}:{a:Actions,day:string}){
 const [idx,setIdx]=useState(0),start=useRef(0)
 const slides=stageIds.map(findEvent).filter(f=>f.end>=day)
 if(!slides.length)return null
 const f=slides[idx%slides.length]
 const change=(d:number)=>setIdx((idx+d+slides.length)%slides.length)
 const data:Record<string,string[]>={
 'storm-shenzhen':['STORM','风暴电音节 · 深圳站'],
 'siam-songkran':['SIAM','泼水电音节 · 曼谷站'],
 'ultra-japan':['ULTRA','日本超世代音乐节 · 东京站'],
 'edc-thailand':['EDC','雏菊电音嘉年华 · 泰国站']}
 const [title,sub]=data[f.id]
 return <section className="hero" aria-label="精选电音节" onTouchStart={e=>start.current=e.touches[0].clientX} onTouchEnd={e=>{const diff=e.changedTouches[0].clientX-start.current;if(Math.abs(diff)>60)change(diff<0?1:-1)}}>
  <img className={'stage '+(f.id==='storm-shenzhen'?'':'otherstage')} key={f.id} src={photo(f)} alt="" fetchPriority="high"/>
  <div className="wrap hero-wrap">
   <div className="hero-copy" key={title} aria-live="polite">
    <div className="feature"><AudioLines size={17} strokeWidth={2.6}/>焦点推荐</div>
    <h1>{title}</h1><div className="subtitle">{sub}</div>
    <div className="metadata"><span><CalendarDays/>{span(f)}</span><i/><span><MapPin/>{f.venue}</span></div>
    <div className="hero-actions"><Stay a={a} f={f}/><button className="glass" onClick={()=>a.details(f)}>活动详情</button><Like a={a} f={f}/></div>
   </div>
   {slides.length>1&&<><div className="pager">{slides.map((s,i)=><button aria-label={'切换至 '+s.name} key={s.id} onClick={()=>setIdx(i)} className={i===idx?'on':''}/>)}</div>
   <div className="arrows"><button aria-label="上一场" className="round" onClick={()=>change(-1)}><ChevronLeft/></button><button aria-label="下一场" className="round" onClick={()=>change(1)}><ChevronRight/></button></div></>}
  </div>
 </section>
}
function Calendar({a,list,date}:{a:Actions,list:Festival[],date:string}){
 const months=[...new Set(list.flatMap(f=>[f.start.slice(0,7),f.end.slice(0,7)]))].sort()
 const [month,set]=useState(months[0])
 if(!month)return <p className="empty">暂时没有已公布的场次</p>
 const first=month+'-01',idx=months.indexOf(month),last=new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7),0)).getUTCDate()
 const off=(new Date(first).getUTCDay()+6)%7
 const dates=Array.from({length:Math.ceil((last+off)/7)*7},(_,i)=>shift(first,i-off))
 const scheduled=list.filter(f=>f.start<=month+'-31'&&f.end>=first).sort(byDate)
 return <section className="wrap inner calendar">
 <div className="section-line"><Section>电音日历</Section><div className="row">
 <button className="round" aria-label="上个有活动的月份" disabled={idx===0} onClick={()=>set(months[idx-1])}><ChevronLeft/></button>
 <PillSelect value={month} label="日历月份" onChange={set}>{months.map(m=><option key={m} value={m}>{dateName(m)}</option>)}</PillSelect>
 <button className="round" disabled={idx===months.length-1} aria-label="下个有活动的月份" onClick={()=>set(months[idx+1])}><ChevronRight/></button></div></div>
 <div className="month-grid">{[...'一二三四五六日'].map(d=><div className="weekday" key={d}>{d}</div>)}
 {dates.map(d=><div key={d} className={'day '+(d.startsWith(month)?'':'dim')}><b className={d===date?'current':''}>{Number(d.slice(-2))}</b>
 {d.startsWith(month)&&scheduled.filter(f=>f.start<=d&&f.end>=d).map(f=><button key={f.id} onClick={()=>a.details(f)}>{f.city}<span> · {f.name}</span></button>)}</div>)}</div>
 <h3>本月场次</h3>
 {scheduled.map(f=><div key={f.id} className="agenda"><button onClick={()=>a.details(f)}><img alt="" src={photo(f)}/><span><strong>{f.name}</strong><small>{span(f)}　{place(f)}</small></span></button>
 <button className="quiet" onClick={()=>saveICS(f)}><CalendarPlus size={18}/>存到日历</button><Stay a={a} f={f} small/></div>)}</section>
}

export default function Atlas({date}:{date:string}){
 const [page,setPage]=useState(0),[profile,setProfile]=useState<Profile>({likes:[],watches:[]}),[notice,note]=useState('')
 const [event,choose]=useState<Festival|null>(null),[stay,book]=useState<{f:Festival,q?:Query}|null>(null)
 const [panel,show]=useState(''),[word,type]=useState(''),[region,select]=useState('全部'),[month,setMonth]=useState(''),[genre,setGenre]=useState(''),[sort,order]=useState('热门推荐')
 const [draftGenre,draft]=useState(''),[draftOrder,orderDraft]=useState(sort)
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null)
 function notify(text:string){note(text);if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>note(''),3100)}
 async function sync(){try{setProfile(await api<Profile>())}catch{notify('收藏与监控暂时无法同步，请刷新重试')}}
 useEffect(()=>{
  let busy=false
  async function tick(){
   if(document.hidden||busy)return
   busy=true
   await sync()
   try{
    const result=await api<{attempts:number;alerts:unknown[]}>({},'/api/refresh')
    if(result.attempts)await sync()
    if(result.alerts?.length)notify('有房价达到目标，请查看提醒')
   }catch{/* Keep previous state when the network goes offline. */}finally{busy=false}
  }
  tick()
  const interval=setInterval(tick,30*60*1000)
  function key(e:KeyboardEvent){if(e.key==='/'&&!document.querySelector('dialog[open]')&&!/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)){e.preventDefault();show('搜索')}}
  window.addEventListener('keydown',key)
  document.addEventListener('visibilitychange',tick)
  return ()=>{clearInterval(interval);window.removeEventListener('keydown',key);document.removeEventListener('visibilitychange',tick)}
 },[])
 async function mutate(body:object,success:string){try{setProfile(await api<Profile>(body));notify(success);return true}catch(e){notify((e as Error).message);return false}}
 function close(){show('');choose(null);book(null);type('')}
 function reset(){select('全部');setMonth('');setGenre('');order('热门推荐')}
 function go(i:number){close();reset();setPage(i);window.scrollTo(0,0)}
 const a:Actions={profile,mutate,notify,sync,like:id=>{const active=!profile.likes.includes(id);mutate({action:'like',id,active},active?'已添加到我的收藏':'已取消收藏')},details:f=>{close();choose(f)},hotels:(f,q)=>{close();book({f,q})}}
 const list=events.filter(f=>f.end>=date)
 const months=[...new Set(list.flatMap(f=>[f.start.slice(0,7),f.end.slice(0,7)]))].sort()
 const visible=(page===3?events.filter(f=>profile.likes.includes(f.id)):list).filter(f=>(region==='全部'||region===group(f))&&(!month||(f.start<=month+'-31'&&f.end>=month+'-01'))&&(!genre||f.genres.includes(genre))).sort((a,b)=>sort==='时间优先'?byDate(a,b):rank(a)-rank(b)||byDate(a,b))
 const alerts=profile.watches.filter(hit)
 const results=list.filter(f=>matches(f,word)).sort(byDate)
 return <>
  <header><div className="wrap top"><button className="logo" aria-label="返回首页" onClick={()=>go(0)}><Brand/></button>
   <nav>{pages.map((p,i)=>{const Icon=icons[i];return <button key={i} aria-current={page===i?'page':undefined} className={page===i?'active':''} onClick={()=>go(i)}><Icon size={18}/>{p}</button>})}</nav>
   <div className="tools"><button className="search" aria-label="搜索电音节或城市" onClick={()=>show('搜索')}><Search size={18}/><span>搜索电音节、城市</span><kbd>/</kbd></button>
   <button className="alarm" aria-label="房价提醒" onClick={()=>show('房价提醒')}><Bell size={22}/>{alerts.length>0&&<i/>}</button></div>
  </div></header>
  <main>
   {page===0&&<Hero a={a} day={date}/>}
   {(page===0||page===3)&&<section className={'wrap browse '+(page===3?'inner':'')}>
    <div className="section-line"><Section>{page===3?'我的收藏':'探索电音节'}</Section>
     <div className="filters">
      <PillSelect label="按月份筛选" value={month} onChange={setMonth} icon={<CalendarDays size={17}/>}><option value="">全部月份</option>{months.map(m=><option key={m} value={m}>{dateName(m)}</option>)}</PillSelect>
      <button className={'outline '+(genre||sort==='时间优先'?'accent':'')} onClick={()=>{draft(genre);orderDraft(sort);show('筛选')}}><SlidersHorizontal size={17}/>筛选</button>
     </div>
    </div>
    <div className="regions">{regions.map(r=><button key={r} className={region===r?'selected':''} onClick={()=>select(r)}>{r}</button>)}{(genre||sort==='时间优先')&&<button className="filter-tag" onClick={()=>{setGenre('');order('热门推荐')}}>{[genre,sort==='时间优先'?sort:''].filter(Boolean).join(' · ')}<X size={14}/></button>}</div>
    {visible.length?<div className="grid">{visible.map(f=><Card key={f.id} f={f} a={a}/>)}</div>:<div className="empty">{page===3&&!profile.likes.length?<><Heart/><h3>还没有收藏电音节</h3><p>点击活动卡片上的爱心，把想去的场次放在一起。</p><button className="primary" onClick={()=>go(0)}>发现电音节</button></>:<><Search/><h3>没有符合条件的场次</h3><button className="outline" onClick={reset}><RotateCcw size={16}/>清除筛选</button></>}</div>}
   </section>}
   {page===1&&<Calendar date={date} list={list} a={a}/>}
   {page===2&&<Monitor a={a} discover={()=>go(0)}/>}
  </main>
  <footer className="wrap"><Brand/><span>场次以主办方公告为准，配图为氛围示意</span><button onClick={()=>show('数据说明')}>数据说明</button></footer>
  {panel&&<Modal label={panel} close={close}><div className="pad">
   <h2>{panel}</h2>
   {panel==='筛选'&&<><h4>排序方式</h4><div className="options">{['热门推荐','时间优先'].map(x=><button className={x===draftOrder?'selected':''} key={x} onClick={()=>orderDraft(x)}>{x}</button>)}</div><h4>音乐风格</h4><div className="options">{['',...genres].map(g=><button key={g} className={draftGenre===g?'selected':''} onClick={()=>draft(g)}>{g||'全部风格'}</button>)}</div>
    <div className="endrow"><button className="quiet" onClick={()=>{draft('');orderDraft('热门推荐')}}>重置</button><button className="primary" onClick={()=>{setGenre(draftGenre);order(draftOrder);close()}}>应用筛选</button></div></>}
   {panel==='搜索'&&<><label className="find"><Search size={21}/><input autoFocus placeholder="输入电音节、城市、场馆或风格" value={word} onChange={e=>type(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&results.length)a.details(results[0])}}/></label>
    <p className="muted">{word?'找到 '+results.length+' 场活动':'即将举办'}</p>
    <div className="results">{results.map(f=><button className="result" onClick={()=>a.details(f)} key={f.id}><img src={photo(f)} alt=""/><span><strong>{f.name}</strong><small>{f.city} · {span(f)}</small></span></button>)}</div>{!results.length&&<p>试试其他城市或活动名</p>}</>}
   {panel==='房价提醒'&&<>{alerts.length?alerts.map(w=><button key={w.id} className="msg" onClick={()=>a.hotels(findEvent(w.q.event),w.q)}><b>{w.current!.name}</b><small>{stamp(w.at!)} · 均价 {money(w.current!.nightly)} / 晚，已达到目标</small></button>):<div className="empty"><Bell/><h3>暂无到价提醒</h3><p>设置每晚目标价后，达到目标的酒店会显示在这里。</p></div>}<button className="primary full" onClick={()=>go(2)}>查看酒店监控</button></>}
   {panel==='数据说明'&&<div className="copy"><h4>活动与场馆</h4><p>活动资料整理于 2026 年 12 月 27 日。详情页附票务或主办方来源。场馆坐标为参考点，周边距离按直线计算。偏远场地与大型场馆请另查路线。</p><h4>报价与监控</h4><p>报价来自 <a href="https://onebookingonline.com/mcp" target="_blank" rel="noreferrer">OneBookingOnline</a>，每次按距离查询最多 30 家，显示人民币整段总价和每晚均价。房型、税费、退订规则或可售库存可能变化，以预订页确认为准。</p><p>焦点活动默认查询开演当天至最后一场次日、2 人 1 间、场馆 5 公里内的可查最低报价。后台按约 6 小时间隔复查，报价源可能返回缓存价。打开网页时也会复查到期的监控。</p><p>监控记录同一入住条件下能查到的最低报价，房型可能不同。没有可核验报价时不会记为零元。时间均为北京时间。入住当天停止监控。</p><h4>素材</h4><p>深圳主视觉由 AI 生成，其他图片用于表现现场氛围。<a href="/images/credits.json" target="_blank">摄影作品来源</a></p></div>}
  </div></Modal>}
  {event&&<Modal close={close} label={event.name}><div className="detail-photo"><img src={photo(event)} alt=""/><Venue f={event}/></div><div className="pad detail">
   <div className="detail-title"><h2>{event.name}</h2><Like a={a} f={event}/></div>
   <p className="row"><CalendarDays size={18}/>{span(event)}</p>
   <a className="row" href={mapUrl(event)} rel="noreferrer" target="_blank"><MapPin size={18}/>{event.venue}</a>
   <div className="styles">{event.genres.map(g=><span key={g}>{g}</span>)}</div>
   <p className="copy">{event.note}</p>
   <a className="source" href={event.source} target="_blank" rel="noreferrer">查看来源 · {event.sourceName}</a>
   <div className="endrow"><button className="outline" onClick={()=>saveICS(event)}><CalendarPlus size={18}/>存到日历</button><Stay a={a} f={event}/></div>
  </div></Modal>}
  {stay&&<Hotels f={stay.f} initial={stay.q} close={close} a={a} monitor={()=>go(2)}/>}
  {notice&&<div className="toast" role="status">{notice}</div>}
 </>
}
