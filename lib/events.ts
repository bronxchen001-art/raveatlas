import east from '../research-east.json'
import south from '../research-south.json'
import type {Festival} from './radar'
import moreEast from '../extra-events.json'
import moreSouth from '../extra-south.json'
import eastLine from '../lineup-east.json'
import southLine from '../lineup-south.json'
const lineups:Record<string,{artists:string[],source:string}>={...eastLine,...southLine}
export const events:Festival[]=([...east,...south,...moreEast,...moreSouth] as Festival[]).map(f=>({
 ...f,lineup:f.lineup||lineups[f.id]?.artists||[],artistSource:lineups[f.id]?.source||f.source
}))
export function findEvent(id:string){
 const f=events.find(item=>item.id===id)
 if(!f) throw Error('未找到这场电音节')
 return f
}
export const images:Record<string,string>={
 'rentz-shenzhen':'crimson.jpg','pillbox-beijing':'orb.jpg','time-lighthouse':'decks.jpg','bellagio-shanghai':'neon.jpg','w-nye-shanghai':'amber.jpg','rentz-chengdu':'blue.jpg','hvob-guangzhou':'emerald.jpg','hvob-shanghai':'cyan.jpg',
 'savaya-nye':'violet.jpg','nye-bkk':'laser.jpg','sentosa-bubbles':'blue.jpg','kontur':'decks.jpg',
 'storm-shenzhen':'storm.png','edc-guangzhou':'pyro.jpg','superparty-hainan':'aerial.jpg',
 'psychedelic-taipei':'orb.jpg','electric-bloom':'amber.jpg','miracle-taiwan':'emerald.jpg',
 'rainbow-disco-club':'decks.jpg','waterbomb-seoul':'cyan.jpg','ultra-japan':'violet.jpg',
 'void-fest':'cyan.jpg',tides:'neon.jpg','zamna-goa':'amber.jpg','zamna-phuket':'blue.jpg',
 'blak-festival':'crimson.jpg','siam-songkran':'laser.jpg','day-zero-bali':'emerald.jpg','elrow-bali':'neon.jpg',
 'tomorrowland-thailand':'pyro.jpg','edc-thailand':'violet.jpg'
}
export const photo=(f:Festival)=>'/images/'+images[f.id]
export const flags:Record<string,string>={'中国内地':'🇨🇳','中国香港':'🇭🇰','中国台湾':'','韩国':'🇰🇷','日本':'🇯🇵','新加坡':'🇸🇬','泰国':'🇹🇭','印度':'🇮🇳','越南':'🇻🇳','印度尼西亚':'🇮🇩','马来西亚':'🇲🇾'}
export const place=(f:Festival)=>(f.region==='中国内地'?'中国':f.region)+(f.region.endsWith(f.city)?'':' · '+f.city)
export const mapUrl=(f:Festival)=>'https://www.google.com/maps/search/?api=1&query='+f.lat+','+f.lng
export const stageIds=['storm-shenzhen','siam-songkran','ultra-japan','edc-thailand']

export const featuredIds=['storm-shenzhen','void-fest','electric-bloom','ultra-japan','siam-songkran','pillbox-beijing','bellagio-shanghai','zamna-goa','tomorrowland-thailand','edc-thailand']
