import {expired,type Festival,type Query,type Quote} from './radar'
import {fetchRates} from './obo'
import {fetchTrivago} from './pilot'

// Search responses are never persisted. Each hotel carries its own clock.
export async function combined(q:Query,f:Festival,licensed?:Promise<Quote>):Promise<Quote>{
 const names=['OBO Travel','trivago','授权源']
 const results=await Promise.allSettled([fetchRates(q,f),fetchTrivago(q,f),...(licensed?[licensed]:[])])
 const missing:string[]=[],quotes:Quote[]=[]
 results.forEach((r,i)=>{if(r.status==='rejected')missing.push(names[i]);else quotes.push(r.value)})
 if(!quotes.length)throw Error('全部报价渠道暂时不可用，请稍后重试')
 const valid=quotes.flatMap(quote=>quote.hotels.map(h=>({...h,at:h.at||quote.at})))
 const fresh=valid.filter(h=>!expired(h.at))
 if(valid.length&&!fresh.length)throw Error('仅返回过期报价，请稍后重试')
 const hotels=fresh.filter(h=>(!q.score||h.rating&&h.rating>=q.score)&&(!q.refundable||h.refund===true))
 hotels.sort((a,b)=>a.km-b.km)
 const at=hotels.length?hotels.map(h=>h.at).sort((a,b)=>Date.parse(a)-Date.parse(b))[0]:new Date().toISOString()
 return {hotels,at,version:3,link:quotes.find(x=>x.link)?.link||'',missing,partial:missing.length>0||quotes.some(x=>x.partial)||fresh.length<valid.length,cached:quotes.some(x=>x.cached)}
}
