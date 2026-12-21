# WanderWhiz Beta 7｜中文项目学习与 BA 面试笔记

以 Beta 7 稳定化分支为例。[总任务清单](../MASTER_TASK_LIST.md)是范围和证据的唯一追踪入口；本笔记解释为什么，这不是第二份待办，也不是线上验收报告。

## 1. 产品要解决什么？

旅行者通常在不同的地图、收藏、日历和账单里反复找信息。WanderWhiz 将发现、每天的计划、实际变更和消费回顾接起来。它不是订房平台，也不承诺全球每条公交线都能查到；AI 能给建议，不能替用户确认或改账。手工建行程不依赖模型。

## 2. 走一遍业务，再读源码

1. **搜索、浏览、收藏。** 先选目的地，再看 Explore、Agenda 或天气。收藏和当天的活动是不同记录：取消收藏不应删掉已安排的活动。无坐标可保留内容，不发明地图点。看 `src/app/pages/Maps.tsx`、`Events.tsx`、`src/utils/tripPlan.ts`。
2. **建旅行、排日程。** My Trip 先选 Journeys/Favorites/Daily Spending/Account，再进入某次旅行。操作靠 trip ID、day ID、stop ID 定位，不猜同名记录是否相同。Pip 草稿须确认才保存。看 `TripPlanner.tsx`、`src/utils/pipItinerary.ts`。
3. **查路、比较、调整、撤销。** 确认的酒店和位置可成为当日起终点。没有真路线，不拿直线冒充。What If 先给建议，已付、已锁定、已开始的地点不能随便挪。Apply 前识别旧预览，Undo 前防止覆盖后续修改。看 `TripRouteCheck.tsx`、`stayRouting.ts`、`whatIfReview.ts`。
4. **消费、回顾、同步。** 不建旅行也能记日常消费。估算和实际支付分开，参考汇率不能重写已记录币种。访客先保留本机，云复制、文件备份、可选工作区各有用途；登录不等于同意上传。看 `TripSync.tsx`、`TravelWorkspacePanel.tsx`、`travelWorkspaceFirebase.ts`。

## 3. 技术是为业务服务的

| 层 | 作用与取舍 |
|---|---|
| React / TypeScript / Vite | 页面、交互和构建。规则可放在 UI 外测试；类型不能替代对第三方回包的运行时检查。 |
| 浏览器存储 / Firebase Auth / Firestore | 访客和断网可写本地；Auth 验身份、Rules 与事务修订做账号隔离和冲突防护。手工云副本不等于工作区自动同步，住宿另有开关。 |
| Node / Vercel API | 服务端验证和规范化外部结果，不把服务密钥给前端。Route Estimate 的覆盖清单是配置而非现场覆盖率。 |
| Leaflet / Valhalla / Geoapify / Redis | Leaflet 负责画图，真实道路由路由服务提供；自建覆盖优先。批准的后备才可走额度预留、去重和结算。时刻表与路线几何不能互相替代。 |
| 数据源 | Open-Meteo 给预报，活动依赖可追踪来源，Python Holidays 的规则估算与官方记录分开，汇率显示来源和更新时间。 |
| Pip | 自然语言提取和草稿辅助。免费模型不可用时保留输入、允许人工规划；不编造时刻、费用、路线或订房状态。 |

## 4. 核心数据字典

| 记录 | 关键字段与规则 |
|---|---|
| SavedItinerary / EditableDay / EditableActivity | `id`、`destination`、`startDate`、`currency`、`days[].id`、活动 `id`；时间按目的地当地日处理。 |
| SavedPlace | `id`、`kind`、可空坐标，活动日期/已核实场次可选；无来源证据不当作确认。 |
| StayDraft | `checkIn/checkOut`、已确认地图点、估算金额和币种、可选付款记录 ID。入住早于退房；估算不是新付款。 |
| Expense | `id`、`amount`、`currency`、`day`、`category`、可选 `itineraryId`；账本保存原币种最小货币单位。 |
| CloudWorkspace | `kind/key/value`、云修订版本、可选住宿修订；冲突和缺数据先停，不能用不完整快照覆盖本机。 |

## 5. User Story → AC → 回归证据

| 需求 | 示例验收条件 | 可追溯证据 |
|---|---|---|
| BM-03 · 旅客要收藏，也能独立记账 | Given 一个已加入旅程的收藏，When 取消收藏，Then 已安排活动仍在；没有旅行也能正常记录支出。 | `tests/browser/full-travel-journey.test.cjs`、`multi-currency-day.test.cjs` |
| BM-05 · 旅客比较后再决定 | 未确认不写入。确认只改目标日并保护固定站点；原计划变更后的旧建议拒绝应用；撤销不覆盖后续修改。 | `tests/what-if-review.test.mts`、`tests/browser/what-if-scenarios.test.cjs` |
| BM-06 · 旅客知道哪段路可信 | 缺地图点不能拼接跳站，不把局部路线说成全程，不给未核实的总时间。 | `tests/browser/trip-route-estimate.test.cjs`、`tests/geoapify-quota.test.mjs`；模拟不代表线上路网。 |
| BM-02 · 同账号换设备能接续 | A 新建、B 改计划和住宿/消费、A 收到；冲突和删除要求处理，跨账号拒绝。 | `tests/firebase/device-copy.e2e.mjs` 为本地模拟；实体设备仍须独立验收。 |

## 6. 异常、发布与面试表达

- 无结果、覆盖不足、超时、账号断网和额度触发不是同一问题。给出针对性的下一步，保留本机数据和原计划。严重天气指向当地官方提醒，不把模型或路线当作安全许可。
- 维护前核对 Main、预览和正式域名各自所指提交。构建 READY 不等于用户已访问新版。先做可复现用例，再验证 typecheck、unit、构建预算及相关浏览器；GitHub 另跑浏览器矩阵、规则与模拟跨设备。真实免费配额、实体设备和实际覆盖另记录。见 [发布检查表](RELEASE-DATA-CHECKLIST.md)、[运维](OPERATIONS.md)。
- 面试可以说：「我把旅行变更拆成比较、确认、保存和撤销，因为建议可以是估算，但更改用户计划要有证据。我把已付款、已预约、已开始定义成保护条件，再加上缺数据、并发变更和撤销的验收。」只说自己实际做过的需求、决策与验证；不把测试账号说成真实用户，不把样本当覆盖率，也不把技术选型当商业成果。
