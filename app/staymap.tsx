"use client"

import { useEffect, useRef, useState, type PointerEvent } from "react"
import { ChevronDown, Crosshair, MapPin, Minus, Plus } from "lucide-react"
import type { Festival, Hotel } from "@/lib/radar"
import "./staymap.css"

type Props = { f: Festival, hotels: Hotel[], radius: number, select: (id: string) => void }
type Point = { x: number, y: number }
type Box = Point & { w: number, h: number }
type Marker = { pos: Point, hotel: Hotel, box: Box, label: string }
const radians = Math.PI / 180
const earth = 6371.0088
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

// Web Mercator in world pixels, north up. Hotel and tile layers use the same projection.
function project(lat: number, lng: number, world: number) {
  return {
    x: world * (lng + 180) / 360,
    y: world * (1 - Math.asinh(Math.tan(clamp(lat, -85.05112878, 85.05112878) * radians)) / Math.PI) / 2,
  }
}

// Project a geodesic ring rather than assuming a constant scale at all latitudes.
function ring(f: Festival, km: number, world: number, origin: Point) {
  const a = f.lat * radians, d = km / earth
  const path: string[] = []
  for (let i = 0; i < 96; i++) {
    const b = i * 2 * Math.PI / 96
    const lat = Math.asin(Math.sin(a) * Math.cos(d) + Math.cos(a) * Math.sin(d) * Math.cos(b))
    const dl = Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(a), Math.cos(d) - Math.sin(a) * Math.sin(lat))
    const p = project(lat / radians, f.lng + dl / radians, world)
    path.push((p.x - origin.x).toFixed(1) + "," + (p.y - origin.y).toFixed(1))
  }
  return "M" + path.join("L") + "Z"
}

const overlaps = (a: Box, b: Box) => a.x < b.x+b.w+4 && b.x < a.x+a.w+4 && a.y < b.y+b.h+4 && b.y < a.y+a.h+4
const coords = (f: Festival) => Math.abs(f.lat).toFixed(4)+(f.lat < 0 ? "°S" : "°N")+"  "+Math.abs(f.lng).toFixed(4)+(f.lng < 0 ? "°W" : "°E")

export function StayMap(props: Props) {
  return <MapView key={props.f.id + "/" + props.radius} {...props}/>
}

function MapView({f,hotels,radius,select}: Props) {
  const root = useRef<HTMLDivElement>(null)
  const drag = useRef<(Point & {id: number}) | null>(null)
  const [{width,height},resize] = useState({width:0,height:0})
  const [visible,setVisible] = useState(false)
  const [hover,highlight] = useState("")
  const [offset,setOffset] = useState({x:0,y:0})
  const [step,setStep] = useState(0)
  const [dragging,setDragging] = useState(false)

  useEffect(()=>{
    const el = root.current
    if (!el) return
    const size = new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect
      resize({width,height})
    })
    const view = new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting))
    size.observe(el)
    view.observe(el)
    return ()=>{size.disconnect(); view.disconnect()}
  },[])

  const located = hotels.filter(h=>Number.isFinite(h.lat) && Number.isFinite(h.lng) && h.nightly>0)
  const reach = Math.max(radius*.35,...located.map(h=>h.km))
  const kmWorld = 2*Math.PI*earth*Math.cos(f.lat*radians)
  const fit = Math.log2(kmWorld*Math.max(68,Math.min(width-72,height-96)/2)/(256*(located.length ? reach : radius)))
  const base = clamp(Math.floor(fit), 8, 17)
  const z = clamp(base + step, 6, 18)
  const world = 256 * 2**z
  const scale = world/kmWorld
  const focus = project(f.lat,f.lng,world)
  const center = {x:width/2+offset.x,y:height/2+offset.y}
  const origin = {x:focus.x-center.x,y:focus.y-center.y}
  const zoom = (dir:number)=>{
    const next = clamp(z+dir,6,18)
    setStep(next-base)
    setOffset({x:offset.x*2**(next-z),y:offset.y*2**(next-z)})
  }
  const home = ()=>{setStep(0); setOffset({x:0,y:0})}

  // Only mount visible tiles. The browser handles standard HTTP caching.
  const tiles = []
  if (visible && width && height) {
    for (let y=Math.floor(origin.y/256);y<Math.ceil((origin.y+height)/256);y++) {
      for (let x=Math.floor(origin.x/256);x<Math.ceil((origin.x+width)/256);x++) {
        if (y<0 || x<0 || x>=2**z || y>=2**z) continue
        const src = "https://tile.openstreetmap.org/"+z+"/"+x+"/"+y+".png"
        tiles.push(
          // eslint-disable-next-line @next/next/no-img-element
          <img key={src} src={src} alt="" width={256} height={256} referrerPolicy="origin" draggable={false}
            style={{left:x*256-origin.x,top:y*256-origin.y}} onError={e=>{e.currentTarget.hidden=true}}/>
        )
      }
    }
  }

  const pins: Marker[] = []
  const dots: {pos:Point,hotel:Hotel}[] = []
  const occupied: Box[] = [
    {x:center.x-27,y:center.y-23,w:54,h:46},
    {x:width-49,y:7,w:43,h:115}, {x:0,y:0,w:191,h:45},
  ]
  const free = (b:Box)=>b.x>=6 && b.x+b.w<=width-6 && b.y>=6 && b.y+b.h<=height-26 && !occupied.some(r=>overlaps(b,r))
  // Offer lower prices first choice of label position. The line always ends
  // at the true hotel coordinates, even when many hotels share a building.
  for (const hotel of located.sort((a,b)=>a.nightly-b.nightly)) {
    const p = project(hotel.lat!,hotel.lng!,world)
    const pos = {x:p.x-origin.x,y:p.y-origin.y}
    if (pos.x<0 || pos.x>width || pos.y<0 || pos.y>height-22) continue
    dots.push({pos,hotel})
    const label = "¥"+Math.round(hotel.nightly).toLocaleString("en-US")
    const w = Math.max(52,19+label.length*8), h=27
    const right = pos.x>=center.x ? 1 : -1
    const down = pos.y>=center.y ? 1 : -1
    const dx = (w/2+10)*right, dy = 23*down
    const offsets = [[0,dy],[dx,0],[0,-dy],[-dx,0],[dx,dy],[-dx,dy],[dx,-dy],[-dx,-dy],
      [0,dy*2.4],[dx,dy*2.4],[-dx,dy*2.4],[0,-dy*2.4],[dx,-dy*2.4],[-dx,-dy*2.4]]
    const box = offsets.map(([x,y])=>({x:pos.x+x-w/2,y:pos.y+y-h/2,w,h})).find(free)
    if (box) { occupied.push(box); pins.push({pos,box,label,hotel}) }
  }

  const unit = [0.05,0.1,0.2,0.5,1,2,5,10,20,50,100].find(k=>k*scale>=48) ?? 100
  const rings = Array.from({length:8},(_,i)=>Math.round(unit*(i+1)*100)/100)
  const focusHotel = located.find(h=>h.id===hover)
  const stop = (event: PointerEvent<HTMLDivElement>)=>{
    if (drag.current?.id === event.pointerId) {drag.current=null; setDragging(false)}
  }
  const interactive = (target:EventTarget) => target instanceof Element && target.closest("button,a,select")
  return <div className="staymap">
    <div ref={root} className={"staymap-screen"+(dragging?" is-dragging":"")} tabIndex={0} role="region"
      aria-label={f.venue+"附近酒店地图，方向键移动，加减键缩放，Home 键回到会场"}
      onPointerDown={e=>{
        if (interactive(e.target) || e.button!==0 || drag.current) return
        drag.current={id:e.pointerId,x:e.clientX-offset.x,y:e.clientY-offset.y}
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragging(true)
      }}
      onPointerMove={e=>{
        const d=drag.current
        if (d && d.id===e.pointerId) setOffset({x:e.clientX-d.x,y:e.clientY-d.y})
      }}
      onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
      onDoubleClick={e=>{if (!interactive(e.target)) zoom(1)}}
      onKeyDown={e=>{
        if (e.target!==e.currentTarget || e.ctrlKey || e.metaKey) return
        const moves: Record<string,number[]> = {ArrowLeft:[48,0],ArrowRight:[-48,0],ArrowUp:[0,48],ArrowDown:[0,-48]}
        if (moves[e.key]) setOffset({x:offset.x+moves[e.key][0],y:offset.y+moves[e.key][1]})
        else if (e.key==="+" || e.key==="=") zoom(1)
        else if (e.key==="-") zoom(-1)
        else if (e.key==="Home") home()
        else return
        e.preventDefault()
      }}>
      <div className="staymap-grid" style={{backgroundPosition:center.x+"px "+center.y+"px"}}/>
      <div className="staymap-tiles">{tiles}</div>
      {width>0 && <svg className="staymap-vector" width={width} height={height} aria-hidden>
        {rings.map(r=>
          <path key={r} d={ring(f,r,world,origin)} stroke="#50ebff" fill="none"
            strokeOpacity={r === radius ? .75 : .42} strokeDasharray={r===radius?"5 4":"2 4"} strokeWidth={1}/>)}
        <path d={"M"+center.x+",0V"+height+" M0,"+center.y+"H"+width} stroke="#50ebff" strokeWidth={1} opacity=".22"/>
        {pins.map(({box,pos,hotel})=><line key={hotel.id} x1={pos.x} y1={pos.y} x2={box.x+box.w/2} y2={box.y+box.h/2}
          stroke="#7defff" strokeOpacity={hover===hotel.id?1:.7} strokeWidth={1.35}/>)}
        {dots.map(({pos,hotel})=><circle key={hotel.id} cx={pos.x} cy={pos.y} r={hover===hotel.id?6:3.25}
          fill="#50ebff" stroke="#081928" strokeWidth={1}/>)}
      </svg>}
      {width>0 && <div className="staymap-center" style={{left:center.x-23,top:center.y-19}}><MapPin size={14}/>会场</div>}
      {pins.map(({box,hotel:h,label},i)=><button type="button" key={h.id}
        style={{left:box.x,top:box.y,width:box.w,height:box.h}}
        className={"staymap-pin"+(i===0?" first":"")} onClick={()=>select(h.id)}
        onFocus={()=>highlight(h.id)} onBlur={()=>highlight("")} onMouseEnter={()=>highlight(h.id)} onMouseLeave={()=>highlight("")}
        title={h.name+" · "+h.km.toFixed(2)+" km"} aria-label={h.name+"，每晚均价"+h.nightly+"元，查看报价"}>{label}</button>)}
      <div className="staymap-caption">
        <i aria-hidden>N</i>均价 · 元 / 晚
        {located.length>0 && <div className="staymap-picker">
          {located.length} 条 <ChevronDown size={13}/>
          <select aria-label="查看地图上所有酒店报价" value="" onChange={e=>{if (e.target.value) select(e.target.value)}}>
            <option value="" disabled>选择酒店查看报价</option>
            {located.map(h=><option value={h.id} key={h.id}>
              ¥{h.nightly.toFixed(2)} · {h.name} · {h.source === "OBO" ? "OBO Travel" : h.advertiser || h.source}
            </option>)}
          </select>
        </div>}
      </div>
      <div className="staymap-controls">
        <button type="button" title="放大" aria-label="放大" disabled={z===18} onClick={()=>zoom(1)}><Plus size={17}/></button>
        <button type="button" title="缩小" aria-label="缩小" disabled={z===6} onClick={()=>zoom(-1)}><Minus size={17}/></button>
        <button type="button" title="回到会场" aria-label="回到会场" onClick={home}><Crosshair size={17}/></button>
      </div>
      <div className="staymap-unit">每圈 {unit<1?unit*1000+" m":unit+" km"}</div>
      <a className="staymap-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
    </div>
    <div className="staymap-bar">
      <MapPin size={14}/><span title={focusHotel?.name??f.venue}>{focusHotel?.name??f.venue}</span>
      <small>{focusHotel?focusHotel.km.toFixed(2)+" km":coords(f)}</small>
    </div>
  </div>
}
