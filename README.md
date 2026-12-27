# RaveAtlas 3

面向个人的中文亚洲电音节地图、行程和酒店追价工具。用 Vinext、Cloudflare Worker 和 D1 构建。本项目按单人私有环境设计，同一站点的所有访问者共用收藏和追价数据。请保持仅本人访问。多人使用需要独立鉴权、用户隔离和刷新授权。

## 本机快速启动

使用 Node.js 24 和 npm，在仓库根目录执行以下命令。

```sh
npm ci
npm run build:local
npm run start:local
```

访问 [本机网页](http://127.0.0.1:5217/)。macOS 也可以在构建后双击 `out/RaveAtlas/启动电音节网页.command`。需要复制给自己的其他 Mac 时，保留整个 `out/RaveAtlas` 文件夹。测试命令为 `npm test`。

本机版自动初始化或升级 SQLite 数据库，位置为 `~/Library/Application Support/RaveAtlas/prices.sqlite`。它和云端数据相互独立。追价、收藏和账户密钥均不随仓库分发。默认按需查价，自动更新价格需要另行配置[获授权的报价源](FEED.md)。本机后台检查需要电脑保持唤醒、服务持续运行。

## 活动和地图

活动资料见 research-east.json、research-south.json、extra-events.json、extra-south.json，部分阵容见 lineup-east.json 和 lineup-south.json。日期使用演出当地日历，结束日期为最后一次开演日。场馆、开演日和阵容由人工核对，主办方改期后要复核位置与住宿日期。新城市也要检查 lib/radar.ts 的时区映射。亚洲底图使用 Natural Earth 和 NASA Black Marble，酒店地图使用 OpenStreetMap。图片资料见 ARTWORK.md 和 public/images/credits.json。

## 查价和追价

- 用户查询期间，服务端向 [OBO Travel](https://onebookingonline.com/api-terms) 和 [trivago](https://mcp.trivago.com/docs) 发送场馆坐标、住宿日期、半径、人数、人民币币种等查价条件。每次 1 间房，1 至 4 位成人，1 至 30 晚。前端将同一时刻的相同请求合并。OBO 的房型和退款政策按需分步查询。
- 直线距离根据坐标复算，晚均价按整段总价除以晚数。多来源可覆盖同一家酒店。对照价只在必要字段完整且条件相同时计算价差。未披露税费、部分覆盖、失败和过期各自标记。普通报价只存在本次查询中，最多 30 分钟，不进入历史或后台抓取。升级后清理旧的混合查价缓存。
- 保存个人查询条件或已订订单后，可以重新查价、核实条件、记录自己的含税总价。房型追价比较同条件的记录，区域和酒店低价不算同房降价。以分为单位比较整段总价与预算。净节省按原单总价扣除新单总价、退改及额外交通费计算。页面展示近 30 笔历史，12 小时前的记录仅作参考。
- 免费取消截止按活动当地时间输入。截止前 24 小时内首次检查生成站内提醒，已读和外部回执独立。用户可下载带时区换算的日历文件，导入后由日历客户端控制提醒。不会预订或退订。达到取消时限或入住日后停止追价，入住当天仍可提醒尚未到期的取消期限。
- 若有允许定期查询和保存历史的供应商，可按 [接口说明](FEED.md) 配置。只有匹配该源的追价可自动采样。未配置时，刷新只检查期限和已有提醒，不会伪造价格变化。

## 云端版开发和测试

使用 Node.js 24 和 npm。执行 npm ci 和 npm run build。按编号顺序对本机预览数据库执行 drizzle 中尚未应用的 SQL，每份一次。示例命令如下，后续替换 SQL 文件名。

    node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_confused_leopardon.sql
    npm run dev
    node_modules/.bin/tsc --noEmit
    node --test tests/*.mjs

测试使用内存数据库或模拟响应。本机独立版、预览和线上数据库彼此分离。不要将本机服务暴露到公网。

## 计划检查

关联定时任务每 6 小时检查一次。用 Sites get_site 确认仍为本人私有后，仅向当前站点的 /api/refresh 发送空 JSON 对象的 POST，使用当次服务授权且禁止记录令牌。相同住宿条件分组，每批最多 3 组，remaining 非零时最多共 8 批。失败仅重试一次。通过 GET /api/radar 的 run、watches 和 notices 回读。若后台不可达，打开站点时也会检查期限，页面可见时每 30 分钟再检查。

仅将实际通知的 alerts 按 id 向本站 /api/radar POST 发送 {"action":"sent","ids":[...]}，保留站内未读。失败、未匹配或覆盖不足不能推断售罄。后台状态以最近一次服务端检查为准，查价是否成功另看每条追价。
