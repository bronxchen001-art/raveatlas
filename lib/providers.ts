import type {Festival,Query,Quote} from './radar'
import {fetchRates} from './obo'
import {fetchTrivago,combineQuotes} from './pilot'

export async function combined(q:Query,f:Festival):Promise<Quote>{
 const [one,two]=await Promise.allSettled([fetchRates(q,f),fetchTrivago(q,f)])
 let quote:Quote
 if(one.status==='fulfilled')quote=two.status==='fulfilled'?combineQuotes(one.value,two.value):one.value
 else if(two.status==='fulfilled')quote=two.value
 else throw one.reason
 const missing=[...(one.status==='rejected'?['OBO']:[]),...(two.status==='rejected'?['trivago']:[])]
 const hotels=quote.hotels.filter(h=>(!q.score||h.rating&&h.rating>=q.score)&&(!q.refundable||h.refund===true)).map(h=>({...h,at:h.at||quote.at}))
 // Keep the response time of each source separate. No cross-property ID guessing.
 const fresh=hotels.filter(h=>Date.now()-Date.parse(h.at)<12*3600000)
 if(hotels.length&&!fresh.length)throw Error('渠道仅返回过期报价，请稍后再试')
 const at=fresh.length?fresh.map(h=>h.at).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]:quote.at
 return {...quote,at,version:2,hotels:fresh,missing,partial:quote.partial||missing.length>0||fresh.length!==hotels.length}
}
