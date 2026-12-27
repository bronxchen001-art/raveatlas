import http from 'node:http'
import {readFileSync,readdirSync} from 'node:fs'
import {join,extname,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {refresh,state,dispatch} from '../lib/store'
const port=5217, host='127.0.0.1', base='http://'+host+':'+port
const root=join(dirname(fileURLToPath(import.meta.url)),'web')
const staticFiles=new Map(readdirSync(root,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>{const path=join(f.parentPath,f.name);return [path.slice(root.length),path]}))
const types={'.ttf':'font/ttf','.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'}
const open=()=>{if(!process.argv.includes('--no-open'))spawn('open',[base],{stdio:'ignore'}).unref()}
const server=http.createServer(async(req,res)=>{
 const finish=(code,payload,type='application/json')=>{
  res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin'})
  res.end(type==='application/json'&&!Buffer.isBuffer(payload)?JSON.stringify(payload):payload)
 }
 const path=req.url.split('?')[0]
 if(req.headers.host!==host+':'+port||req.headers.origin&&req.headers.origin!==base)return finish(403,{})
 try{
  if(req.method==='GET'){
   if(path==='/api/radar')return finish(200,await state())
   if(path==='/local/status')return finish(200,{app:'raveatlas-local'})
   const file=staticFiles.get(path==='/'?'/index.html':path)
   return file?finish(200,readFileSync(file),types[extname(file)]||'text/plain'):finish(404,{})
  }
  if(req.method!=='POST'||req.headers['content-type']!=='application/json')return finish(400,{})
  if(path==='/api/refresh')return finish(200,await refresh(true))
  if(path!=='/api/radar')return finish(404,{})
  let source='';for await(const chunk of req){source+=chunk;if(source.length>65536)return finish(413,{})}
  const params=JSON.parse(source)
  return finish(200,await dispatch(params))
 }catch(e){console.error(e.message);finish(400,{message:/[\u4e00-\u9fff]/.test(e.message)?e.message:'操作未成功，请重试'})}
})
let active=false
async function tick(){
 if(active)return
 active=true
 try{
  for(let i=0;i<8;i++){
   const r=await refresh()
   if(r.attempts)console.log(new Date().toLocaleString('zh-CN'),'查询',r.attempts,'组，失败',r.failed,'组。')
   for(const alert of r.alerts)console.log(alert.status,alert.festival,alert.name,alert.message)
   if(r.alerts.length)await dispatch({action:'sent',ids:r.alerts.map(a=>a.id)})
   if(!r.remaining)break
  }
 }catch(e){console.error('复查失败',e.message)}
 finally{active=false}
}
server.on('error',async e=>{
 if(e.code==='EADDRINUSE'){
  try{const r=await fetch(base+'/local/status',{redirect:'error'});if((await r.json()).app==='raveatlas-local'){console.log('本机版已运行');open();return}}catch{}
 }
 console.error('启动失败，请检查端口 5217 是否可用。');process.exitCode=1
})
server.listen(port,host,()=>{
 console.log('RaveAtlas 本机版已启动',base)
 console.log('请保留这个窗口，每 6 小时检查取消期限，授权报价源另行配置。按 Control + C 停止。')
 open()
 setTimeout(tick,500)
 setInterval(tick,6*60*60*1000)
})
