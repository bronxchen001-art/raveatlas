export type Query={event:string,checkIn:string,checkOut:string,adults:number,radius:number,refundable:boolean,score?:number}
export type Quote={at:string,partial:boolean,hotels:Hotel[],link:string,cached:boolean,version?:number,missing?:string[]}
export type Hotel={source?:'trivago'|'OBO'|'授权源',roomId?:string,planId?:string,bed?:string,deadline?:string,penalty?:string,payment?:string,eligibility?:string, at?:string, advertiser?:string, lat?:number, lng?:number, rating?:number,offers?:{advertiser:string,total:number,url:string,refund:boolean|null,included:boolean|null}[],id:string,name:string,stars:number,km:number,total:number,nightly:number,image:string,url:string,refund:boolean|null,room:string,board:string,included:boolean|null}
export type Sample = {at:string,nightly:number,total:number,hotel:string}
export type Rule={mode:'area'|'hotel'|'room'|'booked',terms:string,limit:number,original:number,ends:string,cost:number,signature?:string,source?:'trivago'|'OBO'|'授权源'|'自录',bed?:string,board?:string}
export type Notice={id:string,watchId:string,kind:string,message:string,created:number,seen:number,sent:number}
export type Watch = {rule:Rule,reason?:string,lastAt?:string,automatic:boolean,id:string,q:Query,hotelId:string,name:string,target:number,created:number,history:Sample[],current:Hotel|null,at:string|null,checked:number,error:string|null,partial:boolean}
export type Market={source?:string,at:string,min:number,median:number,count:number,partial:boolean,channels:string[],previous?:number,low:number,mean:number,times:number}
export type Profile = {notices?:Notice[],feed?:boolean,run?:{finished:number,failed:number,attempts:number},prices?:Record<string,Market>,likes:string[],watches:Watch[],featured?:{q:Query,at:string|null,checked:number,h:Hotel|null,partial:boolean,error:string|null}}
export type Festival = {id:string,name:string,city:string,region:string,venue:string,lat:number,lng:number,start:string,end:string,genres:string[],source:string,sourceName:string,note:string,lineup?:string[],artistSource?:string}
export const day=86400000
export const today=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10)
export const shift=(date:string,d:number)=>new Date(Date.parse(date)+d*day).toISOString().slice(0,10)
export const nights=(q:Query)=>(Date.parse(q.checkOut)-Date.parse(q.checkIn))/day
export const defaultQuery=(f:Festival):Query=>({event:f.id,checkIn:f.start,checkOut:shift(f.end,1),adults:2,radius:5,refundable:false})
export const match=(quote:Quote|null,id:string)=>quote?.hotels.filter(h=>!id||h.id===id).sort((a,b)=>a.total-b.total)[0]??null
export const validDate=(s:string)=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&shift(s,0)===s
export const parseQuery=(q:Query):Query=>{
 if(!q||typeof q.event!=='string'||!validDate(q.checkIn)||!validDate(q.checkOut)||nights(q)<1||nights(q)>30)throw Error('请设置 1 至 30 晚的有效入住日期')
 if(q.checkIn<=today()||q.checkIn>shift(today(),400))throw Error('支持查询明天起 400 天内的入住日期')
 if(![1,2,3,4].includes(q.adults)||![1,3,5,10,20].includes(q.radius)||(q.score!=null&&![0,7,8,9].includes(q.score))||typeof q.refundable!=='boolean')throw Error('请检查人数或距离')
 return {event:q.event,checkIn:q.checkIn,checkOut:q.checkOut,adults:q.adults,radius:q.radius,refundable:q.refundable,...(q.score&&[7,8,9].includes(q.score)?{score:q.score}:{})}
}
export const stale=(w:Watch)=>!w.at||!Number.isFinite(Date.parse(w.at))||Date.parse(w.at)>Date.now()||Date.now()-Date.parse(w.at)>=12*3600000
export const hit=(w:Watch)=>!closed(w)&&!w.error&&!stale(w)&&!!w.current&&(w.current.total==null||!w.q.checkOut?w.current.nightly<=w.target:amountInCents(w.current.total)<=amountInCents(w.target)*nights(w.q))

export function variation(w:Watch){
 const [prior,last]=w.history.slice(-2)
 if(!w.current||!prior||!last||w.error||stale(w)||last.at!==w.at||closed(w))return null
 if(w.rule?.mode==='area'||w.rule?.mode==='hotel')return null
 const a=amountInCents(prior.total??prior.nightly),b=amountInCents(last.total??last.nightly)
 return a>0?100*(b-a)/a:null
}
export const minRate=(list:Hotel[])=>[...list].sort((a,b)=>a.total-b.total)[0]
export const channel=(h:Hotel)=>h.advertiser||h.source||'OBO'
export const uniqueChannels=(list:Hotel[])=>Array.from(new Set(list.flatMap(h=>[channel(h),...(h.offers||[]).map(o=>o.advertiser)])))

export const amountInCents=(n:number)=>Math.round(n*100)
export const sourceName=(s?:string)=>s==='OBO'?'OBO Travel':s||'来源待核'
export const offerKey=(h:Hotel)=>JSON.stringify([h.id,h.roomId,h.planId,h.advertiser])
export const roomKey=(h:Hotel)=>{
 const fields=[h.source,h.id,h.advertiser,h.roomId,h.planId,h.room,h.bed,h.board,h.refund,h.included,h.payment,h.penalty,h.eligibility,h.refund?h.deadline:'无免费取消']
 return h.included===true && fields.every(x=>typeof x==='boolean'||typeof x==='string'&&x.trim()) ? JSON.stringify(fields) : ''
}
export const offset=(f:Festival)=>['日本','韩国'].includes(f.region)?'+09:00':f.region==='印度'?'+05:30':['泰国','越南'].includes(f.region)?'+07:00':'+08:00'
export const closed=(w:Watch,now=Date.now())=>w.q.checkIn<=today()||Boolean(w.rule?.ends&&Date.parse(w.rule.ends)<=now)
export const labels={area:'周边低价',hotel:'酒店低价',room:'指定房型',booked:'已订追价'}
export const saving=(rule:Rule,total:number)=>(amountInCents(rule.original)-amountInCents(total)-amountInCents(rule.cost))/100
export const expired=(at:string,ms=30*60000)=>!Number.isFinite(Date.parse(at))||Date.now()-Date.parse(at)>=ms
