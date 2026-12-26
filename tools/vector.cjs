// Project Natural Earth (world-atlas, 1:50m) on the same lat/lng grid as the NASA lights layer.
// Optional regeneration: npm install --no-save world-atlas@2 topojson-client@3
const fs=require('fs'),topology=require('world-atlas/countries-50m.json'),topo=require('topojson-client')
const path=poly=>poly.filter(ring=>ring.some(([x,y])=>x>30&&x<180&&y>-42&&y<78)).map(ring=>ring.map(([x,y],i)=>(i?'L':'M')+Math.round(x*100)+','+Math.round((90-y)*100)).join('')+'Z').join('')
let land=topo.feature(topology,topology.objects.countries).features.map(f=>(f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates).map(path).filter(Boolean).map(d=>'<path d="'+d+'"/>').join('')).join('')
const lines=topo.mesh(topology,topology.objects.land).coordinates
let coast=lines.map(line=>{let last=false;return line.map(([x,y])=>{const here=x>28&&x<180&&y>-44&&y<80; const p=here?((last?'L':'M')+Math.round(x*100)+','+Math.round((90-y)*100)):'';last=here;return p}).join('')}).join('')
fs.writeFileSync('public/terrain.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="3000 1200 15000 12000" preserveAspectRatio="none"><defs><linearGradient id="land" gradientUnits="userSpaceOnUse" x1="9200" y1="1500" x2="12000" y2="11600"><stop stop-color="#13223c"/><stop offset=".5" stop-color="#172d47"/><stop offset="1" stop-color="#122338"/></linearGradient></defs><g fill="url(#land)" fill-rule="evenodd" stroke="#29425f" stroke-width="4" stroke-linejoin="round">'+land+'</g><path d="'+coast+'" fill="none" stroke="#3c627e" stroke-width="4.3"/></svg>')
