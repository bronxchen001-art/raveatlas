"use client"
import {useEffect,useRef,useState} from 'react'
import {Search,Heart,Bell,X,BedDouble,ChevronLeft,ChevronRight,CalendarDays,MapPin,SlidersHorizontal,AudioLines,CalendarPlus,Radio,Check,Compass,ChartNoAxesCombined,RotateCcw,CalendarCheck,ChevronDown} from 'lucide-react'
import {type Festival,type Profile,type Query,hit,shift} from '@/lib/radar'
import {events,stageIds,photo,place,mapUrl,findEvent} from '@/lib/events'
import {type Actions,api,Modal,PillSelect,Stay,Like,Venue,Card,span,saveICS,dateName,stamp,money} from './ui'
import {Hotels,Monitor} from './hotels'

import {Explorer} from './map'
import {Lineups,Trips} from './journeys'
import {Earth,Headphones,Info,Route,Radar} from 'lucide-react'
import {variation} from '@/lib/radar'
const pages=['电音地图','演出日历','酒店雷达','我的行程','DJ 阵容']
const icons=[Earth,CalendarDays,Radar,Route,Headphones]
const byDate=(a:Festival,b:Festival)=>a.start.localeCompare(b.start)
const matches=(f:Festival,kw:string)=>[f.name,f.city,f.region,...f.genres,f.venue,...(f.lineup||[])].join(' ').toLowerCase().includes(kw.trim().toLowerCase())
function Brand(){return <span className="brand"><img src="/favicon.svg" alt=""/>Rave<span>Atlas</span></span>}
function Section({children}:{children:React.ReactNode}){return <h2 className="section-title"><i aria-hidden="true"/>{children}</h2>}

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
 const [panel,show]=useState(''),[word,type]=useState('')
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
    for(let i=0;i<8;i++){
     const result=await api<{attempts:number;alerts:unknown[];remaining:number}>({},'/api/refresh')
     if(result.attempts)await sync()
     if(result.alerts?.length)notify('有新的房价提醒')
     if(!result.remaining)break
    }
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

 function go(i:number){close();setPage(i);window.scrollTo(0,0)}
 const a:Actions={profile,mutate,notify,sync,like:id=>{const active=!profile.likes.includes(id);mutate({action:'like',id,active},active?'已添加到我的收藏':'已取消收藏')},details:f=>{close();choose(f)},hotels:(f,q)=>{close();book({f,q})}}
 const list=events.filter(f=>f.end>=date)
 const alerts=profile.watches.filter(w=>hit(w)||Math.abs(variation(w)??0)>=10)
 const results=list.filter(f=>matches(f,word)).sort(byDate)
 return <>
  <header><div className="wrap top"><button className="logo" aria-label="返回首页" onClick={()=>go(0)}><Brand/></button>
   <nav>{[0,1,4,2,3].map(i=>{const p=pages[i],Icon=icons[i];return <button key={i} aria-current={page===i?'page':undefined} className={page===i?'active':''} onClick={()=>go(i)}><Icon size={18}/>{p}</button>})}</nav>
   <div className="tools"><button className="search" aria-label="搜索电音节、城市或 DJ" onClick={()=>show('搜索')}><Search size={18}/><span>搜索电音节、城市或 DJ</span><kbd>/</kbd></button>
   <button className="alarm" aria-label="房价提醒" onClick={()=>show('房价提醒')}><Bell size={22}/>{alerts.length>0&&<i/>}</button><button aria-label="数据说明" title="活动与报价数据说明" className="about" onClick={()=>show('数据说明')}><Info size={20}/></button></div>
  </div></header>
  <main className={page===0?'mainmap':''}>
   {page===0&&<Explorer a={a} date={date} list={list} info={()=>show('数据说明')}/>}
   {page===3&&<Trips a={a} discover={()=>go(0)}/>}
   {page===4&&<Lineups a={a} list={list}/>}
   {page===1&&<Calendar date={date} list={list} a={a}/>}
   {page===2&&<Monitor a={a} discover={()=>go(0)}/>}
  </main>
  {page!==0&&<footer className="wrap"><Brand/><span>场次以主办方公告为准，配图为氛围示意</span><button onClick={()=>show('数据说明')}>数据说明</button></footer>}
  {panel&&<Modal label={panel} close={close}><div className="pad">
   <h2>{panel}</h2>
   {panel==='搜索'&&<><label className="find"><Search size={21}/><input autoFocus placeholder="输入电音节、城市、DJ 或风格" value={word} onChange={e=>type(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&results.length)a.details(results[0])}}/></label>
    <p className="muted">{word?'找到 '+results.length+' 场活动':'即将举办'}</p>
    <div className="results">{results.map(f=><button className="result" onClick={()=>a.details(f)} key={f.id}><img src={photo(f)} alt=""/><span><strong>{f.name}</strong><small>{f.city} · {span(f)}</small></span></button>)}</div>{!results.length&&<p>试试其他城市或活动名</p>}</>}
   {panel==='房价提醒'&&<>{alerts.length?alerts.map(w=><button key={w.id} className="msg" onClick={()=>a.hotels(findEvent(w.q.event),w.q)}><b>{w.current!.name}</b><small>{stamp(w.at!)} · 均价 {money(w.current!.nightly)} / 晚，{hit(w)?'已达到目标':'较前次变动 '+variation(w)+'%'}</small></button>):<div className="empty"><Bell/><h3>暂无房价提醒</h3><p>达到目标或两次均价波动达到 10% 时，在这里查看。</p></div>}<button className="primary full" onClick={()=>go(2)}>查看酒店雷达</button></>}
   {panel==='数据说明'&&<div className="copy"><h4>活动与场馆</h4><p>活动资料整理于 2026 年 12 月 27 日。详情页附票务或主办方来源。场馆坐标为参考点，周边距离按直线计算。偏远场地与大型场馆请另查路线。</p><h4>报价与监控</h4><p>报价来自 <a href="https://mcp.trivago.com/docs" target="_blank" rel="noreferrer">trivago</a> 与 <a href="https://onebookingonline.com/mcp" target="_blank" rel="noreferrer">OneBookingOnline</a>。不同来源可能收录同一酒店，统计按各渠道酒店的最低报价计算，显示人民币整段总价和每晚均价。房型、税费、退订规则或可售库存可能变化，以预订页确认为准。</p><p>地图默认查询开演当天至最后一场次日、2 人 1 间、场馆 5 公里内的可查最低报价。精选场次和已设监控按约 6 小时间隔复查，报价源可能返回缓存价。打开网页时也会复查到期的监控。</p><p>监控记录同一入住条件下能查到的最低报价，房型可能不同。没有可核验报价时不会记为零元。报价时间为北京时间，trivago 以返回时间为准。活动日期按当地时间。入住当天停止监控。</p><h4>地图和配图</h4><p>亚洲地图采用 Natural Earth 地理数据和 NASA Black Marble 2016 夜光图。酒店街道图来自 OpenStreetMap。坐标与路线仅作出行参考。</p><p>深圳主视觉由 AI 生成，其他图片用于表现现场氛围。<a href="/images/credits.json" target="_blank">摄影作品来源</a></p></div>}
  </div></Modal>}
  {event&&<Modal close={close} label={event.name}><div className="detail-photo"><img src={photo(event)} alt=""/><Venue f={event}/></div><div className="pad detail">
   <div className="detail-title"><h2>{event.name}</h2><Like a={a} f={event}/></div>
   <p className="row"><CalendarDays size={18}/>{span(event)}</p>
   <a className="row" href={mapUrl(event)} rel="noreferrer" target="_blank"><MapPin size={18}/>{event.venue}</a>
   <div className="styles">{event.genres.map(g=><span key={g}>{g}</span>)}</div>
   <p className="copy">{event.note}</p>
   <h4>演出阵容</h4>{event.lineup?.length?<div className="artists-list">{event.lineup.map(n=><span key={n}>{n}</span>)}</div>:<small>暂未核实本届阵容</small>}
   {event.artistSource&&event.artistSource!==event.source&&<a className="source lineup-source" href={event.artistSource} rel="noreferrer" target="_blank">阵容来源</a>}
   <a className="source" href={event.source} target="_blank" rel="noreferrer">查看来源 · {event.sourceName}</a>
   <div className="endrow"><button className="outline" onClick={()=>saveICS(event)}><CalendarPlus size={18}/>存到日历</button><Stay a={a} f={event}/></div>
  </div></Modal>}
  {stay&&<Hotels f={stay.f} initial={stay.q} close={close} a={a} monitor={()=>go(2)}/>}
  {notice&&<div className="toast" role="status">{notice}</div>}
 </>
}
