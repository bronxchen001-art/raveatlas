import type {Watch} from './radar'

const utc=(ms:number)=>new Date(ms).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z'
const escapeText=(s:string)=>s.replace(/\\/g,'\\\\').replace(/[;,]/g,'\\$&').replace(/[\r\n]+/g,'\\n')
function fold(line:string){
 const encoder=new TextEncoder()
 let bytes=0,out=''
 for(const c of line){
  const size=encoder.encode(c).length
  if(bytes+size>75){out+='\r\n ';bytes=1}
  out+=c;bytes+=size
 }
 return out
}

// Generate only on request. Keep private prices, booking terms and links out of the calendar.
export function deadlineCalendar(w:Pick<Watch,'id'|'name'|'rule'>,now=Date.now()){
 const end=Date.parse(w.rule.ends)
 if(w.rule.mode!=='booked'||!Number.isFinite(end)||end<=now)return ''
 const summary=escapeText('酒店免费取消截止 · '+w.name)
 const alerts=[{lead:86400000,trigger:'-P1D'},{lead:7200000,trigger:'-PT2H'}]
 const upcoming=alerts.filter(({lead})=>end-now>lead)
 if(!upcoming.length&&end-now>60000)upcoming.push({lead:60000,trigger:'-PT1M'})
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//RaveAtlas//Hotel reminders//ZH','BEGIN:VEVENT',
  'UID:deadline-'+escapeText(w.id)+'@raveatlas','DTSTAMP:'+utc(now),'DTSTART:'+utc(end),
  'SUMMARY:'+summary,'DESCRIPTION:请在截止前核对酒店原订单及退改条款。','CLASS:PRIVATE','TRANSP:TRANSPARENT',
  ...upcoming.flatMap(({trigger})=>['BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:'+trigger,'DESCRIPTION:'+summary,'END:VALARM']),
  'END:VEVENT','END:VCALENDAR','']
 return lines.map(fold).join('\r\n')
}
