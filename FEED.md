# 可选的授权酒店报价接口

只有在供应商允许自动查询、展示和保存报价历史，且能按下述协议返回数据时，才配置此源。管理员在 Worker 服务端设置完整 HTTPS 地址 `RAVE_FEED_URL` 和私密令牌 `RAVE_FEED_KEY`，两项都存在才启用。令牌只填值，无需加 Bearer 前缀。请勿把密钥写入前端、仓库、地址或响应。未连接时不产生此源的报价。此接口不执行预订。

## 请求

站点向配置的单一地址 POST JSON，使用 `Authorization: Bearer <令牌>`。只接受直接返回的 HTTP 200 及 application/json。超时 15 秒，不跟随重定向。响应上限 256 KiB 和 100 条方案。每次查询 1 间房、1 至 4 名成人、无儿童、1 至 30 晚，使用目的地当地入住日期。坐标为 WGS84，半径单位为千米，评分为十分制，0 表示不限。

```json
{
  "version": 1,
  "event": "storm-shenzhen",
  "checkIn": "2026-12-31",
  "checkOut": "2027-01-02",
  "adults": 2,
  "rooms": 1,
  "children": 0,
  "currency": "CNY",
  "latitude": 22.70119,
  "longitude": 113.76934,
  "radiusKm": 5,
  "refundableOnly": false,
  "minRating": 0
}
```

## 响应

以下为虚构的协议示例。实际调用时，请原样回传查询条件，并填写真实报价时间。每次响应的所有方案必须来自同一时点、同一查询。

```json
{
  "query": {
    "version": 1, "event": "storm-shenzhen", "checkIn": "2026-12-31", "checkOut": "2027-01-02",
    "adults": 2, "rooms": 1, "children": 0, "currency": "CNY",
    "latitude": 22.70119, "longitude": 113.76934, "radiusKm": 5,
    "refundableOnly": false, "minRating": 0
  },
  "quotedAt": "2026-12-27T08:00:00+08:00",
  "cached": false,
  "complete": true,
  "offers": [
    {
      "hotelId": "H1", "roomId": "R1", "planId": "P1", "status": "available",
      "name": "示例酒店", "room": "标准房", "bed": "双床", "board": "双早",
      "advertiser": "示例渠道", "latitude": 22.71, "longitude": 113.77,
      "rating": 8.5, "stars": 4,
      "currency": "CNY", "taxesAndFeesIncluded": true, "totalFen": 56001,
      "refundable": true, "freeCancellationUntil": "2026-12-30T18:00:00+08:00",
      "penalty": "截止后收首晚房费", "payment": "at_property", "eligibility": "public",
      "bookingUrl": "https://booking.example.invalid/deal/p1"
    },
    {"hotelId": "H2", "roomId": "R1", "planId": "P1", "status": "sold_out"}
  ]
}
```

- `quotedAt` 必须为带时区的 ISO 8601 时间。禁止用响应发送时间刷新旧价格的时间戳。接口拒绝未来或满 12 小时的快照。站点进一步限制到 30 分钟，超过该时限的报价不展示、不写入追价记录。缓存命中须标记 `cached: true`。
- `complete` 表示该源已完整返回符合条件的方案。限流、截断或仅有部分渠道时填 false。只有完整响应才可用空数组表示没有匹配的可订报价。售罄条目只需三个 ID 和 `sold_out`，不会计为零价。
- 三个 ID 均须长期稳定，使用 1 至 80 位英文字母、数字、点、下划线或短横线。酒店 ID 在该源内全局唯一，同一酒店的名称和定位须一致。每个酒店、房型、方案组合只能出现一次。不同渠道的方案须有不同 ID。同店多方案分别保留，应用内酒店 ID 统一加 `feed:` 前缀。
- 可订报价要求人民币、公开价、全部强制税费已计入。整段总价 `totalFen` 使用正整数分，示例为 560.01 元。限制价或税费不全的方案请在上游排除。付款方式支持 `prepay` 或 `at_property`。预订链接须为 HTTPS 且对应相同条件，不得携带本接口的凭据。站点不抓取此链接。
- 仅在当前仍可免费取消时填写 `refundable: true` 及带时区的有效截止时间，否则填 false 和 null。两种情形都要写明罚则。除可省略的星级和评分外，示例中可订方案的字段均必填，文本标签最多 160 字符。
- 查询条件不一致、金额或条款错误、重复方案及无法确认完整性的空结果会使本次快照失效。站点二次校验距离、评分和免费取消条件。酒店距离为直线估算。

在项目根目录运行 `node --test tests/feed.mjs`，测试通过内存响应验证协议，不调用真实供应商。
