import {allow,reply,refresh} from '@/lib/store'
export const dynamic='force-dynamic'
export async function POST(request:Request){
 if(!allow(request))return reply({message:'仅接受同源 JSON 请求'},403)
 const fromPage=!!request.headers.get('origin')
 return reply(await refresh(fromPage))
}
