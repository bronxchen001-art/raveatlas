"use client"
import {useEffect,useRef,useState} from 'react'
import {AudioLines,MapPin,CalendarDays,X,Minus,Plus,Crosshair,Layers,Globe2,BedDouble,ChevronRight,Map as MapIcon,SlidersHorizontal,Heart,ChevronDown,ChevronUp,LocateFixed,RotateCcw,Clock3,Radio,LoaderCircle} from 'lucide-react'
import {type Festival,day,defaultQuery,today} from '@/lib/radar'
import {photo,place,featuredIds,flags} from '@/lib/events'
import {type Actions,queryHotels,Like,PillSelect,money,stamp,span,dateName} from './ui'

const regionList=['全部地区','中国内地','港澳台','日韩','东南亚','南亚']
const regions=(f:Festival)=>f.region==='中国内地'?1:f.region.startsWith('中国')?2:['日本','韩国'].includes(f.region)?3:f.region==='印度'?5:4
const labels:[string,number,number,number?][]=[
 ['中国',104.7,36.1,1],['蒙古',102,46,1],['印度',78.7,22,1],['日本',141.2,38.9,1],['越南',106.8,15.7,1],['缅甸',96.8,21,1],['泰国',100.6,16.8,1],['菲律宾',123.3,14.8,1],['马来西亚',114.5,3.5,1],['印度尼西亚',112.5,-3,1],['韩国',127.3,35,1],
 ['西安',108.94,34.34],['乌鲁木齐',87.62,43.82],['哈尔滨',126.53,45.8],['武汉',114.3,30.58],['重庆',106.55,29.55],['拉萨',91.14,29.65],['札幌',141.35,43.06],['福冈',130.4,33.59],['大连',121.62,38.91],['昆明',102.83,24.88],['河内',105.85,21.02],['加尔各答',88.36,22.57],['曼德勒',96.08,21.95],['万象',102.63,17.98],['新德里',77.2,28.6],['马尼拉',120.98,14.6],['雅加达',106.84,-6.21],['达沃',125.62,7.07],['孟买',72.87,19.07],['福州',119.3,26.08],['乌兰巴托',106.91,47.92],['青岛',120.38,36.07],['南京',118.8,32.06],['清迈',98.98,18.79],['新潟',139.04,37.91],['广岛',132.45,34.39],['釜山',129.08,35.18],['厦门',118.1,24.48],['沙巴',116.07,5.98],['兰州',103.82,36.06],['高雄',120.3,22.62],['长沙',112.98,28.2],['贵阳',106.65,26.65],['沈阳',123.43,41.8],['南宁',108.37,22.82],['大阪',135.5,34.69]
]
const marketSort=(f:Festival)=>featuredIds.includes(f.id)?featuredIds.indexOf(f.id):99
const sorts=['精选优先','即将开演','房价从低到高']
type Point={x:number,y:number}
const clamp=(n:number,l:number,h:number)=>Math.max(l,Math.min(h,n))
const center={lng:118.5,lat:23,z:1}
type Cluster=Point&{items:Festival[]}
const gap=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
const city=(f:Festival)=>f.id==='waterbomb-seoul'?'首尔站':f.city
function World({list,chosen,choose,a,active,close,open,refresh,loading,failed}:{list:Festival[],chosen:Festival,choose:(f:Festival)=>void,a:Actions,active:boolean,close:()=>void,open:()=>void,refresh:()=>void,loading:boolean,failed:boolean}){
 const host=useRef<HTMLDivElement>(null),[size,measure]=useState({w:960,h:740}),[cam,setCam]=useState(center),[night,toggle]=useState(true)
 const [rate,mode]=useState(false),[options,setOptions]=useState<Festival[]>([])
 const drag=useRef<{x:number,y:number,cam:typeof center}|null>(null)
 const fingers=useRef(new Map<number,Point>()),stretch=useRef(0)
 const {w,h}=size,small=w<610,scale=Math.min(w/(small?48:70),h/(small?37:54))*cam.z,sy=scale*1.09
 const pos=(lng:number,lat:number)=>({x:w*.5+(lng-cam.lng)*scale,y:h*(small?.44:.47)+(cam.lat-lat)*sy})
 const move=(c:typeof center)=>setCam({lng:clamp(c.lng,69,152),lat:clamp(c.lat,-10,51),z:clamp(c.z,.68,8)})
 const zoom=(by:number)=>move({...cam,z:cam.z*by})
 const p=pos(chosen.lng,chosen.lat)
 const hidden=(pt:Point)=>pt.x<45||pt.x>w-55||pt.y<82||pt.y>h-48||(!small&&pt.x>w-360&&pt.y>h-402&&active)
 useEffect(()=>{if(!host.current)return;const obs=new ResizeObserver(([entry])=>{const {width,height}=entry.contentRect;if(width&&height)measure({w:width,h:height})});obs.observe(host.current);return ()=>obs.disconnect()},[])
 useEffect(()=>{if(hidden(p))move({lng:chosen.lng+(small?0:Math.min(7,106/scale)),lat:chosen.lat,z:cam.z});setOptions([])},[chosen.id])
 const groups:Cluster[]=[]
 for(const item of [chosen,...list.filter(f=>f.id!==chosen.id)]){
  const pt=pos(item.lng,item.lat)
  const near=groups.find(g=>gap(pt,g)<(small?44:57)||g.items[0].city===item.city&&gap(pt,g)<70)
  if(near)near.items.push(item);else groups.push({...pt,items:[item]})
 }
 const placed:Point[]=[]
 const names=labels.map(([title,lon,lat,large],i)=>{
  const pt=pos(lon,lat)
  if(pt.x<0||pt.x>w||pt.y<0||pt.y>h||groups.some(g=>gap(pt,g)<(large?58:48))||placed.some(o=>gap(pt,o)<(large?53:37))||(!large&&i>23&&cam.z<1.35))return null
  placed.push(pt);return <span className={large?'land-title':'town'} style={{left:pt.x,top:pt.y}} key={title}>{title}</span>
 })
 const pinch=()=>{const pts=[...fingers.current.values()];return pts.length>=2?gap(pts[0],pts[1]):0}
 const release=(i:number)=>{fingers.current.delete(i);drag.current=null;stretch.current=0}
 const origin=pos(30,78),world=pos(-180,90)
 return <div className="world" ref={host} aria-label="亚洲电音活动地图">
  <div className="atlas-base" role="application" aria-label="拖动地图，双击放大" tabIndex={0}
   onDoubleClick={e=>{const r=e.currentTarget.getBoundingClientRect();move({lng:cam.lng+(e.clientX-r.left-w/2)/scale,lat:cam.lat-(e.clientY-r.top-h*.47)/sy,z:cam.z*1.45})}}
   onKeyDown={e=>{if(['ArrowUp','ArrowDown','ArrowRight','ArrowLeft','+','-'].includes(e.key)){e.preventDefault();move({lng:cam.lng+(e.key==='ArrowRight'?80:e.key==='ArrowLeft'?-80:0)/scale,lat:cam.lat+(e.key==='ArrowUp'?80:e.key==='ArrowDown'?-80:0)/sy,z:cam.z*(e.key==='-'?.8:e.key==='+'?1.25:1)})}}}
   onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);fingers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});drag.current={x:e.clientX,y:e.clientY,cam};stretch.current=pinch();setOptions([])}}
   onPointerMove={e=>{if(!fingers.current.has(e.pointerId)||!drag.current)return;fingers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});const d=drag.current;if(stretch.current){move({...d.cam,z:d.cam.z*pinch()/stretch.current});return}
     move({...d.cam,lng:d.cam.lng-(e.clientX-d.x)/scale,lat:d.cam.lat+(e.clientY-d.y)/sy})}}
   onPointerUp={e=>release(e.pointerId)} onPointerCancel={e=>release(e.pointerId)}>
    <div className="terrain" style={{left:origin.x,top:origin.y,width:scale*150,height:sy*120}}/>
    {night&&<div className="light-layer" style={{left:world.x,top:world.y,width:scale*360,height:sy*180}}/>}
    <div className="gridlines" style={{backgroundSize:scale*5+'px '+sy*5+'px',backgroundPosition:world.x+'px '+world.y+'px'}}/>
    {names}
  </div>
  {groups.slice().reverse().map(g=>{
    const f=g.items[0], on=f.id===chosen.id,price=a.profile.prices?.[f.id],count=g.items.length
    if(g.x<-50||g.x>w+50||g.y<-55||g.y>h+55)return null
    return <button style={{left:g.x,top:g.y}} key={f.id} className={'beacon '+(on?'lit ':'')+(count>1?'grouped':'')} aria-label={city(f)+' '+count+' 场，'+f.name} onClick={()=>{
     if(count>1){setOptions(g.items)}else{choose(f);setOptions([]);open()}
    }}>
     {on&&<span className="pulse-rings"/>}
     <span className="pin-core">{on?<AudioLines size={22}/>:count>1?count:<span/>}</span>
      {on&&count>1&&<span className="cluster-count">{count}</span>}
     <span className="city-pin">{city(f)}{rate&&price&&<b>{money(price.min)}<small>{price.source}</small></b>}</span>
    </button>
  })}
  <div className="view-mode"><button className={!rate?'on':''} onClick={()=>mode(false)}><MapPin size={16}/>电音分布</button><button className={rate?'on':''} onClick={()=>mode(true)}><BedDouble size={17}/>酒店价格</button></div>
  <div className="map-tools">
   <button title="放大地图" aria-label="放大地图" disabled={cam.z>=8} onClick={()=>zoom(1.35)}><Plus/></button>
   <button title="缩小地图" aria-label="缩小地图" disabled={cam.z<=.68} onClick={()=>zoom(.74)}><Minus/></button>
   <button title="恢复全景" aria-label="恢复全景" onClick={()=>setCam(center)}><Crosshair/></button>
   <button title="切换夜间灯光" aria-label="切换夜间灯光" onClick={()=>toggle(!night)} className={night?'night':''}><Layers/></button>
  </div>
  {active&&<Spotlight key={chosen.id} f={chosen} a={a} close={close} loading={loading} failed={failed} refresh={refresh}/>}
  {options.length>0&&<div className="location-menu"><div><strong>附近 {options.length} 场活动</strong><button onClick={()=>setOptions([])} aria-label="收起附近场次"><X size={18}/></button></div>{options.map(f=><button key={f.id} onClick={()=>{choose(f);setOptions([]);open()}}><img alt="" src={photo(f)}/><span>{f.name}<small>{f.city} · {span(f)}</small></span></button>)}</div>}
  <div className="credit"><a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a>　<a href="https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/" target="_blank" rel="noreferrer">NASA Black Marble</a></div>
 </div>
}
function Spotlight({f,a,close,loading,failed,refresh}:{f:Festival,a:Actions,close:()=>void,loading:boolean,failed:boolean,refresh:()=>void}){
 const price=a.profile.prices?.[f.id],left=Math.round((Date.parse(f.start)-Date.parse(today()))/day)
 return <aside className="spotlight">
  <div className="spot-top"><img alt="" src={photo(f)}/><div className="shade"/>
   <span className="countdown"><Clock3 size={14}/>{left>0?'距开演 '+left+' 天':'进行中'}</span>
   <button className="round" aria-label="收起所选活动" onClick={close}><X/></button>
   <button className="spot-title" onClick={()=>a.details(f)}><h2>{f.name}</h2><small><CalendarDays size={15}/>{span(f)}</small></button>
  </div>
  <div className="spot-content">
   <button className="venue-link" onClick={()=>a.details(f)}><MapPin size={16}/><span>{f.venue}</span><ChevronRight size={16}/></button>
   <div className="price-area">
    <div className="spot-bar"><b><BedDouble size={17}/>周边酒店</b><small>5 km 内 · 2 人 1 间</small></div>
    {price?<><div className="spot-data"><div><strong>{money(price.min)}</strong><small> / 晚起</small></div><span>{price.count} 条报价</span></div>
    <div className="spot-caption">{price.source} · {stamp(price.at)} · {price.partial?'部分报价':'参考价'}</div></>:left<=0?<small>请选择明天及以后的入住日期</small>:loading?<div className="checking"><LoaderCircle size={17} className="spin"/>正在核对演出期间的房价</div>:<button className="text-button" onClick={refresh}><RotateCcw size={15}/>{failed?'暂无可用报价，重试':'查询演出期间房价'}</button>}
   </div>
   <div className="spot-buttons"><button className="primary" onClick={()=>a.hotels(f)}><BedDouble size={18}/>查看酒店与监控</button><button className="outline" onClick={()=>a.details(f)}>活动详情</button></div>
  </div>
 </aside>
}
export function Explorer({a,date,list,info}:{a:Actions,date:string,list:Festival[],info:()=>void}){
 const [region,setRegion]=useState('0'),[month,setMonth]=useState(''),[genre,setGenre]=useState(''),[sort,setSort]=useState(sorts[0])
 const [fav,toggle]=useState(false),[active,setActive]=useState('storm-shenzhen'),[card,display]=useState(true),[mobile,change]=useState(false)
 const [loading,wait]=useState(false),[failed,fail]=useState(false),[attempt,retry]=useState(0)
 const side=useRef<HTMLDivElement>(null)
 const months=[...new Set(list.flatMap(f=>[f.start.slice(0,7),f.end.slice(0,7)]))].sort()
 const genres=[...new Set(list.flatMap(f=>f.genres))].sort()
 const filtered=list.filter(f=>(!Number(region)||regions(f)===Number(region))&&(!month||f.start<=month+'-31'&&f.end>=month+'-01')&&(!genre||f.genres.includes(genre))&&(!fav||a.profile.likes.includes(f.id)))
 const prices=a.profile.prices||{}
 filtered.sort((b,c)=>(sort===sorts[0]?marketSort(b)-marketSort(c):sort===sorts[2]?(prices[b.id]?.min??Infinity)-(prices[c.id]?.min??Infinity):0)||b.start.localeCompare(c.start))
 const chosen=filtered.find(f=>f.id===active)||filtered[0]
 function clear(){setRegion('0');setMonth('');setGenre('');toggle(false);display(true)}
 useEffect(()=>{display(true);side.current?.scrollTo(0,0)},[region,genre,month,fav])
 function select(f:Festival){setActive(f.id);display(true);side.current?.querySelector('[data-id="'+f.id+'"]')?.scrollIntoView({behavior:'smooth',block:'nearest'})}
 useEffect(()=>{
   let live=true,handle:ReturnType<typeof setTimeout>
   wait(false);fail(false)
   if(!chosen||chosen.start<=date||!card||document.hidden||prices[chosen.id]&&!attempt)return
   wait(true)
   const request=async()=>{
    try{
     const r=await queryHotels(defaultQuery(chosen))
     if(live&&r.quote)a.remember(defaultQuery(chosen),r.quote)
     if(live)fail(!!r.error||!r.quote?.hotels.length)
    }catch{if(live)fail(true)}finally{if(live)wait(false)}
   }
   handle=setTimeout(request,420)
   return ()=>{live=false;clearTimeout(handle)}
 },[chosen?.id,attempt,card])
 return <section className={'explorer '+(mobile?'phone-map':'')}>
  <aside className="rail">
   <div className="rail-head">
    <div className="rail-title"><h1>亚洲电音节</h1><span>{filtered.length}</span>
     <button aria-label="只看收藏" title="只看收藏" className={fav?'fav-active':''} onClick={()=>toggle(!fav)}><Heart size={17} fill={fav?'currentColor':'none'}/>收藏</button>
    </div>
    <div className="rail-filter">
     <PillSelect value={region} label="选择地区" onChange={setRegion}>{regionList.map((r,i)=><option key={r} value={i}>{r}</option>)}</PillSelect>
     <PillSelect value={month} label="选择月份" onChange={setMonth}><option value="">全部月份</option>{months.map(m=><option key={m} value={m}>{dateName(m)}</option>)}</PillSelect>
     <PillSelect value={genre} label="选择风格" onChange={setGenre}><option value="">全部风格</option>{genres.map(g=><option key={g}>{g}</option>)}</PillSelect>
    </div>
    <div className="rail-sort"><span>活动列表</span><PillSelect value={sort} label="场次排序" onChange={setSort}>{sorts.map(s=><option key={s}>{s}</option>)}</PillSelect></div>
   </div>
   <div className="event-feed" ref={side}>
    {filtered.map(f=><article key={f.id} data-id={f.id} className={'festival '+(f===chosen&&card?'picked':'')}>
     <button className="act" onClick={()=>{if(window.innerWidth<=860||f===chosen&&card)a.details(f);else select(f)}}>
      <img alt="" src={photo(f)}/><div className="row-info"><strong>{f.name}</strong>
       <span className="rail-place"><MapPin size={14}/>{place(f)}</span>
       <span><CalendarDays size={14}/>{span(f)}</span></div>
     </button>
     <div className="row-stay"><button onClick={()=>a.hotels(f)}><BedDouble size={15}/>{prices[f.id]?<><b>{money(prices[f.id].min)}</b><span>/ 晚起 · {prices[f.id].source}</span></>:<span>{f.start>date?'查询周边房价':'附近酒店'}</span>}</button></div>
     <Like a={a} f={f}/>
    </article>)}
    {!filtered.length&&<div className="empty"><MapPin/><h3>{fav?'没有符合条件的收藏':'没有符合条件的活动'}</h3><button className="outline" onClick={clear}>清除筛选</button></div>}
    <button className="rail-credit" onClick={info}>活动与报价来源</button>
   </div>
  </aside>
  {chosen?<World list={filtered} chosen={chosen} choose={select} a={a} active={card} close={()=>display(false)} open={()=>display(true)} loading={loading} failed={failed} refresh={()=>retry(i=>i+1)}/>:<div className="empty-world"><Globe2 size={56}/><h3>暂无匹配活动</h3><button className="outline" onClick={clear}>查看全部</button></div>}
  <button className="phone-switch" onClick={()=>change(!mobile)}>{mobile?<SlidersHorizontal size={17}/>:<MapIcon size={17}/>}{mobile?'列表':'地图'}</button>
 </section>
}
