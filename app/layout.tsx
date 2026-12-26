import type { Metadata } from "next"
import "./globals.css"

export const metadata:Metadata={
 title:"RaveAtlas 亚洲电音节 · 酒店价格监控",
 description:"发现亚洲电音节，收藏演出日程，按会场、日期与入住人数追踪周边酒店价格。",
 icons:{icon:"/favicon.svg"}
}
export default function Layout({children}:{children:React.ReactNode}){
 return <html lang="zh-CN"><body>{children}</body></html>
}
