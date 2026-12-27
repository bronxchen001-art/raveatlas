import {build} from 'esbuild'
import {copyFile, cp, mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const dest=resolve(root,'out/RaveAtlas')
await mkdir(dest,{recursive:true})
await cp(resolve(root,'public'),resolve(dest,'web'),{recursive:true})
for(const [src,out] of [
 ['local/index.html','web/index.html'],
 ['drizzle/0000_confused_leopardon.sql','schema.sql'],
 ['drizzle/0001_serious_charles_xavier.sql','market.sql'],
 ['drizzle/0002_bitter_archangel.sql','radar.sql'],
 ['local/启动电音节网页.command','启动电音节网页.command'],
 ['local/使用说明.txt','使用说明.txt'],
 ['ARTWORK.md','ARTWORK.md'],
 ['FEED.md','FEED.md']
]) await copyFile(resolve(root,src),resolve(dest,out))
await build({
 absWorkingDir:root,entryPoints:['local/server.mjs'],platform:'node',format:'esm',
 target:'node24',bundle:true,outfile:resolve(dest,'server.mjs'),
 alias:{'cloudflare:workers':resolve(root,'local/db.mjs')}
})
await build({
 absWorkingDir:root,entryPoints:['local/browser.jsx'],target:'es2022',jsx:'automatic',
 external:['/Unbounded.ttf','/terrain.svg','/night.jpg'],minify:true,
 define:{'process.env.NODE_ENV':'"production"'},bundle:true,outfile:resolve(dest,'web/main.js')
})
console.log('本机版已生成，目录为 out/RaveAtlas')
