import {allow,reply,dispatch,state} from '@/lib/store'
export const dynamic='force-dynamic'
export async function GET(){return reply(await state())}
export async function POST(request:Request){
 if(!allow(request))return reply({message:'请从本站发起请求'},403)
 try{
  const text=await request.text()
  if(text.length>65536)return reply({message:'请求过长'},400)
  const body=JSON.parse(text)
  return reply(await dispatch(body))
 }catch(e){return reply({message:e instanceof Error&&/[\u4e00-\u9fff]/.test(e.message)?e.message:'操作失败，请重试'},400)}
}
