export type Query={event:string,checkIn:string,checkOut:string,adults:number,radius:number,refundable:boolean,score?:number}
export type Quote={at:string,partial:boolean,hotels:Hotel[],link:string,cached:boolean,version?:number,missing?:string[]}
export type Hotel={source?:'trivago'|'OBO', at?:string, advertiser?:string, lat?:number, lng?:number, rating?:number,offers?:{advertiser:string,total:number,url:string,refund:boolean|null,included:boolean|null}[],id:string,name:string,stars:number,km:number,total:number,nightly:number,image:string,url:string,refund:boolean|null,room:string,board:string,included:boolean|null}
export type Sample = {at:string,nightly:number,total:number,hotel:string}
export type Watch = {id:string,q:Query,hotelId:string,name:string,target:number,created:number,history:Sample[],current:Hotel|null,at:string|null,checked:number,error:string|null,partial:boolean}
export type Market={at:string,min:number,median:number,count:number,partial:boolean,channels:string[],previous?:number,low:number,mean:number,times:number}
export type Profile = {prices?:Record<string,Market>,likes:string[],watches:Watch[],featured?:{q:Query,at:string|null,checked:number,h:Hotel|null,partial:boolean,error:string|null}}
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
export const stale=(w:Watch)=>!w.at||Date.now()-Date.parse(w.at)>12*3600000
export const hit=(w:Watch)=>w.q.checkIn>today()&&!w.error&&!stale(w)&&!!w.current&&w.current.nightly<=w.target

export function variation(w:Watch){
 const [prior,last]=w.history.slice(-2)
 if(!w.current||!prior||!last||w.error||stale(w)||last.at!==w.at||today()>=w.q.checkIn)return null
 return Math.round(1000*(last.nightly/prior.nightly-1))/10
}
export const minRate=(list:Hotel[])=>[...list].sort((a,b)=>a.total-b.total)[0]
export const channel=(h:Hotel)=>h.advertiser||h.source||'OBO'
export const uniqueChannels=(list:Hotel[])=>Array.from(new Set(list.flatMap(h=>[channel(h),...(h.offers||[]).map(o=>o.advertiser)])))
