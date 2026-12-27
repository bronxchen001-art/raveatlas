"use client"
import {useEffect,useRef} from "react"
import {X,ChevronDown,Heart,CalendarDays,BedDouble} from 'lucide-react'
import {photo,place,flags} from '@/lib/events'
import {type Festival, type Query, type Profile,type Quote,shift,today} from '@/lib/radar'
export type Actions={
 remember:(q:Query,quote:Quote)=>void,profile:Profile,like:(id:string)=>void,details:(f:Festival)=>void,hotels:(f:Festival,q?:Query,watchId?:string)=>void,
 mutate:(body:object,success:string,onError?:(message:string)=>void)=>Promise<boolean>,sync:()=>Promise<void>,notify:(text:string)=>void
}
export async function api<T>(data?:object,url='/api/radar'):Promise<T>{
 const r=await fetch(url,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'})
 if(!r.ok){const err=await r.json().catch(()=>({})) as {message?:string};throw Error(err.message||'暂时无法连接，请稍后重试')}
 return r.json()
}
// Concurrent foreground searches share only their in-flight promise.
type Result={quote:Quote|null,error:string|null,link?:string}
const pending=new Map<string,Promise<Result>>()
export function queryHotels(q:Query){
 const key=JSON.stringify(q)
 const active=pending.get(key)
 if(active)return active
 const result=api<Result>({action:'search',q}).finally(()=>pending.delete(key))
 pending.set(key,result)
 return result
}
export const money=(n:number)=>'¥'+n.toLocaleString('zh-CN',{minimumFractionDigits:Number.isInteger(n)?0:2,maximumFractionDigits:2})
export const stamp=(s:string|number)=>new Date(s).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
export const span=(f:Festival)=>(f.start===f.end?f.start:f.start+' – '+(f.end.slice(0,4)===f.start.slice(0,4)?f.end.slice(5):f.end)).replaceAll('-','.')
export const short=(d:string)=>d.slice(5).replace('-','.')
export const dateName=(s:string)=>s.slice(0,4)+'年'+Number(s.slice(5,7))+'月'
export function PillSelect({children,label,value,onChange,icon}:{children:React.ReactNode,label:string,value:string,onChange:(v:string)=>void,icon?:React.ReactNode}){
 return <div className="picker">{icon}<select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{children}</select><ChevronDown size={15}/></div>
}
export function Modal({close,label,children,wide=false}:{close:()=>void,label:string,children:React.ReactNode,wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const el=ref.current!;el.showModal();const prev=document.body.style.overflow;document.body.style.overflow='hidden';return ()=>{el.close();document.body.style.overflow=prev}},[])
 return <dialog ref={ref} aria-label={label} className={wide?'wide':''} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}>
  <div className="inside"><button className="round close" onClick={close} aria-label="关闭"><X size={20}/></button>{children}</div></dialog>
}
export function Like({f,a}:{f:Festival,a:Actions}){
 const active=a.profile.likes.includes(f.id)
 return <button className={'round like'+(active?' liked':'')} aria-label={(active?'取消收藏 ':'收藏 ')+f.name} aria-pressed={active} onClick={()=>a.like(f.id)}><Heart size={19} fill={active?'currentColor':'none'}/></button>
}
export function Venue({f}:{f:Festival}){
 return <span className="country">{flags[f.region]&&<span aria-hidden="true">{flags[f.region]}</span>}{place(f)}</span>
}
export function Stay({f,a,small=false}:{f:Festival,a:Actions,small?:boolean}){
 return <button className={small?'small-stay':'primary'} onClick={()=>a.hotels(f)}><BedDouble size={small?17:20}/>{small?'周边酒店':'查看周边酒店'}</button>
}
export function Card({f,a}:{f:Festival,a:Actions}){
 return <article className="event-card">
  <button className="card-main" onClick={()=>a.details(f)}>
   <div className="poster"><img loading="lazy" src={photo(f)} alt=""/><Venue f={f}/></div>
   <div className="card-body"><h3>{f.name}</h3><span className="muted row"><CalendarDays size={16}/>{span(f)}</span></div>
  </button><Like f={f} a={a}/>
  <div className="card-bottom"><div className="styles">{f.genres.slice(0,2).map(g=><span key={g}>{g}</span>)}</div><Stay a={a} f={f} small/></div>
 </article>
}
export function saveICS(f:Festival){
 const date=(s:string)=>s.replaceAll('-','')
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//RaveAtlas//Festivals//ZH','BEGIN:VEVENT','UID:'+f.id+'-'+date(f.start)+'@raveatlas','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z','DTSTART;VALUE=DATE:'+date(f.start),'DTEND;VALUE=DATE:'+date(shift(f.end,1)),'SUMMARY:'+f.name+' · '+f.city,'LOCATION:'+f.venue,'URL:'+f.source,'END:VEVENT','END:VCALENDAR','']
 const url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar;charset=utf-8'}))
 const el=document.createElement('a'); el.href=url;el.download=f.id+'.ics';el.click();setTimeout(()=>URL.revokeObjectURL(url),15000)
}
export function fallbackQuery(f:Festival){
 return {event:f.id,checkIn:shift(today(),1),checkOut:shift(today(),2),adults:2,radius:5,refundable:false}
}
