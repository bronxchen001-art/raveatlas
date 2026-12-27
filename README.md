<h1 align="center"><img src="public/favicon.svg" width="38" height="30" alt=""> RaveAtlas</h1>

<p align="center"><strong>亚洲电音节地图与酒店追价</strong><br>按喜欢的 DJ 找演出，按场馆位置选酒店，在免费取消截止前算清改订能省多少。</p>

<p align="center">
  <a href="#本机快速启动">快速启动</a> ·
  <a href="#周边酒店">周边酒店</a> ·
  <a href="#酒店雷达">酒店雷达</a> ·
  <a href="FEED.md">授权报价接口</a> ·
  <a href="#云端版开发和测试">开发与部署</a>
</p>

![RaveAtlas 亚洲电音地图，左侧按地区、月份和风格选场，右侧显示深圳 STORM 的场馆、演出日期和周边酒店参考价](docs/screenshots/festival-map.jpg)

<p align="center"><sub>RaveAtlas 3 实机截图 · 酒店名称、坐标、房价和订单均为演示数据 · 点击图片查看原图</sub></p>

## DJ 阵容

输入艺人或组合名称，就能找到已公布阵容的相关场次。按地区和月份缩小范围，展开完整阵容，核对主办方公告后把场次收藏到「我的行程」。

![DJ 阵容页展示深圳 STORM、曼谷 SIAM Songkran 和广州 EDC 唤醒之夜的演出日期与艺人](docs/screenshots/dj-lineups.jpg)

## 周边酒店

选中演出后，入住默认从首场当天开始，退房在末场次日。以深圳跨年两晚为例，先看会场 5 公里内的报价分布，再对照酒店位置、退订条件和散场交通费。

| 按住宿条件筛选 | 在地图上选酒店 |
| :--- | :--- |
| [![按入住日期、人数和半径查看 12 条示例报价，样本中位价每晚 478 元](docs/screenshots/nearby-hotels.jpg)](docs/screenshots/nearby-hotels.jpg) | [![深圳国际会展中心附近的酒店价签，选中酒店距场馆直线 0.68 公里，两晚共 1300 元](docs/screenshots/hotel-map.jpg)](docs/screenshots/hotel-map.jpg) |
| 查看每晚低价、中位价和样本量，也能对照一周后的报价。 | 选中价签看整段总价。地图标注直线距离，步行路线需另行核对。 |

## 酒店雷达

已订好酒店时，输入原单含税总价、改订费用和免费取消截止时间。重新查价后，核对房型、早餐、税费与退订条款，点「记一笔」保存同条件价格。

![酒店雷达左侧显示深圳原订单、取消时间及净节省，右侧显示曼谷酒店的目标价与五次价格记录](docs/screenshots/hotel-radar.jpg)

深圳这笔示例订单从 ¥1,680 降至 ¥1,300，扣除 ¥60 额外费用后，**改订净省 ¥320**。点击「下载日历提醒」可将取消期限导入自己的日历。

> 默认支持即时查价和个人记录。普通搜索结果不写入历史，定时追价需要接入[允许保存历史的授权报价源](FEED.md)。应用不会自动预订或退订。

## 本机快速启动

> **部署时请限制访问。** 同一实例的访问者共用收藏和追价数据。个人使用请保持站点私有，多人使用前需增加独立鉴权、用户隔离和刷新授权。

使用 Node.js 24 和 npm，在仓库根目录执行以下命令。

```sh
npm ci
npm run build:local
npm run start:local
```

访问 [本机网页](http://127.0.0.1:5217/)。macOS 也可以在构建后双击 `out/RaveAtlas/启动电音节网页.command`。需要复制给自己的其他 Mac 时，保留整个 `out/RaveAtlas` 文件夹。测试命令为 `npm test`。

本机版自动初始化或升级 SQLite 数据库，位置为 `~/Library/Application Support/RaveAtlas/prices.sqlite`。它和云端数据相互独立。追价、收藏和账户密钥均不随仓库分发。默认按需查价，自动更新价格需要另行配置[获授权的报价源](FEED.md)。本机后台检查需要电脑保持唤醒、服务持续运行。

## 活动和地图

活动资料见 [东亚场次](research-east.json)、[南亚与东南亚场次](research-south.json)、[补充场次](extra-events.json)和[其他活动](extra-south.json)。部分阵容见 [lineup-east.json](lineup-east.json) 和 [lineup-south.json](lineup-south.json)。日期使用演出当地日历，结束日期为最后一次开演日。场馆、开演日和阵容由人工核对，主办方改期后要复核位置与住宿日期。新城市也要检查 [lib/radar.ts](lib/radar.ts) 的时区映射。

亚洲底图使用 Natural Earth 和 NASA Black Marble，酒店地图数据 © [OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright)。图片资料见[主视觉说明](ARTWORK.md)和[摄影作品来源](public/images/credits.json)。

## 查价和追价

- 用户查询期间，服务端向 [OBO Travel](https://onebookingonline.com/api-terms) 和 [trivago](https://mcp.trivago.com/docs) 发送场馆坐标、住宿日期、半径、人数、人民币币种等查价条件。每次 1 间房，1 至 4 位成人，1 至 30 晚。前端将同一时刻的相同请求合并。OBO 的房型和退款政策按需分步查询。
- 直线距离根据坐标复算，晚均价按整段总价除以晚数。多来源可覆盖同一家酒店。对照价只在必要字段完整且条件相同时计算价差。未披露税费、部分覆盖、失败和过期各自标记。普通报价只存在本次查询中，最多 30 分钟，不进入历史或后台抓取。升级后清理旧的混合查价缓存。
- 保存个人查询条件或已订订单后，可以重新查价、核实条件、记录自己的含税总价。房型追价比较同条件的记录，区域和酒店低价不算同房降价。以分为单位比较整段总价与预算。净节省按原单总价扣除新单总价、退改及额外交通费计算。页面展示近 30 笔历史，12 小时前的记录仅作参考。
- 免费取消截止按活动当地时间输入。截止前 24 小时内首次检查生成站内提醒，已读和外部回执独立。用户可下载带时区换算的日历文件，导入后由日历客户端控制提醒。不会预订或退订。达到取消时限或入住日后停止追价，入住当天仍可提醒尚未到期的取消期限。
- 若有允许定期查询和保存历史的供应商，可按 [接口说明](FEED.md) 配置。只有匹配该源的追价可自动采样。未配置时，刷新只检查期限和已有提醒，不会伪造价格变化。

## 云端版开发和测试

云端版使用 Vinext、Cloudflare Workers 和 D1。使用 Node.js 24 和 npm，执行 `npm ci` 和 `npm run build`。按编号顺序对本机预览数据库执行 `drizzle` 中尚未应用的 SQL，每份一次。示例命令如下，后续替换 SQL 文件名。

    node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_confused_leopardon.sql
    npm run dev
    node_modules/.bin/tsc --noEmit
    node --test tests/*.mjs

测试使用内存数据库或模拟响应。本机独立版、预览和线上数据库彼此分离。不要将本机服务暴露到公网。

## 计划检查

关联定时任务每 6 小时检查一次。用 Sites get_site 确认仍为本人私有后，仅向当前站点的 /api/refresh 发送空 JSON 对象的 POST，使用当次服务授权且禁止记录令牌。相同住宿条件分组，每批最多 3 组，remaining 非零时最多共 8 批。失败仅重试一次。通过 GET /api/radar 的 run、watches 和 notices 回读。若后台不可达，打开站点时也会检查期限，页面可见时每 30 分钟再检查。

仅将实际通知的 alerts 按 id 向本站 /api/radar POST 发送 {"action":"sent","ids":[...]}，保留站内未读。失败、未匹配或覆盖不足不能推断售罄。后台状态以最近一次服务端检查为准，查价是否成功另看每条追价。
