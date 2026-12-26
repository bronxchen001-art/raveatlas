# RaveAtlas

中文亚洲电音节日历和酒店监控，使用 Vinext、Cloudflare Worker、D1、trivago 与 OneBookingOnline 的酒店搜索服务。仅用于个人私有站点，收藏、监控和报价保存在站点内的共享数据库。公开或多人使用前须先增加用户级数据隔离，并独立保护刷新入口。

## 内容

活动位于 research-east.json、research-south.json、extra-events.json、extra-south.json。部分阵容单独保存在 lineup-east.json 和 lineup-south.json。日期按当地演出日记录，结束日期取最后一次演出的开演日。各条均列出原始资料链接。主办方改期后要同步复核坐标，按新日期重建监控。活动列表为人工整理，未连接实时票务更新。地图使用 Natural Earth 和 NASA Black Marble 2016 夜光图，街道底图为 OpenStreetMap。首页插图说明见 ARTWORK.md，摄影来源见 public/images/credits.json。

## 报价

Cloudflare Worker 向 https://onebookingonline.com/mcp 和 https://mcp.trivago.com/mcp 发送场馆经纬度、搜索半径、住宿日期、人数、币种及退款条件。所有查询限一间成人客房。同店的多个来源可能分别计入样本，跨日期比较需酒店编号、渠道与已知入住条款均匹配。按酒店坐标二次计算球面距离，供应商返回的整段人民币总价除以晚数作为均价。OBO 使用供应商时间，trivago 使用返回时间。查询结果按完整条件缓存 15 分钟，手动请求最短间隔 1 分钟。最低价是符合筛选的可见样本，房型会变，税费和退订条款以结算页为准。

默认预取即将到来的精选场次，保存 7 日内的统计变化。用户可设置区域最低价或酒店目标价。重复报价按供应商时间去重，单项最多读取最近 90 次有效报价。入住当天停止采样，错误或过期报价不作为新提醒。删除监控会一并清除其历史记录。

## 开发与验证

使用 Node 24 和 npm。首次运行 npm ci，然后 npm run build，按编号顺序将 drizzle 目录下的迁移各运行一次。将下方 SQL 文件名替换成对应文件。

    node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_confused_leopardon.sql
    npm run dev

勿将本机预览开放至公网。本机与托管环境数据库独立。执行 node_modules/.bin/tsc --noEmit 检查类型。运行 node --test tests/*.mjs，无需向报价源发送额外请求。

## 计划刷新

由 Sites 私有站点关联任务调用。每次先用 Sites get_site 读取当前站点，确认仍为本人私有，通过当次返回的服务授权向当前站点的 /api/refresh 发送空 JSON 对象的 POST 请求。只向该站点传递授权，不记录令牌。接口读取未过期的监控与焦点场次，按入住条件分组合并查询，单次最多 3 组。若 remaining 大于零，继续请求至为零，最多共 8 批。请求失败可安全重试一次。GET /api/radar 可回读 checked、at 和报价，核对写入。仅按 alerts 中的新增到价、重新出现报价或均价波动达到 10% 的结果提醒，failed 非零时不能将无结果解释为无房或降价。无需改源码、重新部署或进行预订。
