import {amountInCents as cents,closed,nights,roomKey,saving,type Rule,type Hotel,type Watch,type Quote} from './radar'

export function numberIn(value:unknown,limit:number,zero=false){
 if(typeof value!=='number'||!Number.isFinite(value)||value<(zero?0:0.01)||value>limit)throw Error('请检查金额和波动阈值')
 return cents(value)/100
}
export const clean=(s:unknown,n=150)=>typeof s==='string'?s.trim().replace(/[\x00-\x1f]/g,' ').slice(0,n):''
export function readRule(input:Rule,hotelId:string,checkIn:string,zone:string):Rule{
 if(!input||!['area','hotel','room','booked'].includes(input.mode))throw Error('请选择有效的追价方式')
 const {mode}=input,booked=mode==='booked'
 if((mode==='area')!==!hotelId)throw Error('请确认要追踪的酒店或范围')
 const terms=clean(input.terms),ends=booked?clean(input.ends,40):''
 if((mode==='room'||booked)&&!terms)throw Error('请填写房型和需匹配的条款')
 if(booked&&(!Number.isFinite(Date.parse(ends))||Date.parse(ends)<=Date.now()||Date.parse(ends)>Date.parse(checkIn+'T23:59:59'+zone)))throw Error('免费取消截止须晚于现在，且不晚于入住日')
 const signature=hotelId.startsWith('feed:')&&(mode==='room'||booked)?clean(input.signature,2000):''
 if(hotelId.startsWith('feed:')&&(mode==='room'||booked)&&!signature)throw Error('该报价的可比字段不齐，暂不能锁定房型')
 return {mode,terms,ends,signature,source:hotelId.startsWith('feed:')?'授权源':hotelId.startsWith('trivago:')?'trivago':hotelId.startsWith('manual:')?'自录':hotelId?'OBO':undefined,
  original:booked?numberIn(input.original,30000000):0,cost:booked?numberIn(input.cost,30000000,true):0,
  limit:numberIn(input.limit??10,100)}
}
export const preset=(hotelId:string):Rule=>({mode:hotelId?'hotel':'area',terms:'',ends:'',original:0,cost:0,limit:10})
export function chooseRate(w:Watch,quote:Quote){
 const candidates=quote.hotels.filter(h=>!w.hotelId||w.hotelId===h.id)
 const exact=w.rule.mode==='room'||w.rule.mode==='booked'
 const rows=candidates.filter(h=>h.included===true&&(!exact||!!w.rule.signature&&roomKey(h)===w.rule.signature))
 const best=rows.sort((a,b)=>a.total-b.total)[0]
 if(!best)return {reason:quote.partial?'本轮覆盖不全':candidates.length?'房型或条款变化':'本轮未查到匹配报价'}
 if(quote.partial&&(!w.hotelId||!exact))return {reason:'本轮覆盖不全'}
 return {best}
}
const money=(n:number)=>'¥'+Number(n.toFixed(2))
export function signal(w:Watch,rate:Hotel,previous:Hotel|null,back=false){
 if(closed(w))return null
 const {rule,q}=w,days=nights(q),b=cents(rate.total),a=previous?cents(previous.total):0,goal=cents(w.target)*days
 const parts:string[]=[]
 const exact=rule.mode==='room'||rule.mode==='booked'
 if(back)parts.push('重新查到报价')
 if(b<=goal&&(!a||a>goal))parts.push(!w.hotelId?'周边出现预算内报价':'已达目标价')
 if(exact&&a&&Math.abs(b-a)*10000>=a*cents(rule.limit)){
  const pct=Math.abs(b-a)*100/a
  parts.push('同条件'+(b<a?'降价':'涨价')+Number(pct.toFixed(2))+'%')
 }
 if(rule.mode==='booked'&&saving(rule,rate.total)>0&&(!a||b<a))parts.push('预计净省 '+money(saving(rule,rate.total)))
 if(!parts.length)return null
 return {kind:parts.join(' · '),message:[rate.source==='授权源'?rate.name:'个人记录',days+' 晚总价 '+money(rate.total),'均价 '+money(rate.nightly)+' / 晚',rule.mode==='booked'?'请复核新单并留意原单取消时限':''].filter(Boolean).join(' · ')}
}
