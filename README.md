# Cycling Planner / 骑行路线规划

https://th2552.github.io/cycling-planner/

## English

- Plans bike routes in Singapore in three modes: roads allowed, no roads fastest, no roads with cycling paths first.
- Adds bicycle parking stops at the interval you choose, and warns when a leg is longer.
- Shows the NEA rain forecast for areas on the route.
- Exports GPX and KML for Google My Maps.
- Saves routes in the browser, with a state (New or Verified) and notes. They stay on that device, and Safari may clear them after 7 days without a visit.
- Shows the map full screen, and repeats any of your last three searches with one tap.

**Run:** `npm run serve`, then open http://localhost:8080. There is no build step.

**Test:** `npm test` runs the unit tests. `npm run verify:stops -- --mutants` checks stop placement against 147,620 layouts. `.claude/skills/verify-cycling-planner` drives the real app in a browser.

**Deploy:** GitHub Pages publishes `main` directly (Settings, Pages, Deploy from a branch).

**Parking data:** a workflow refreshes `data/parking.json` each month at 18:00 UTC on the 1st, which is 02:00 on the 2nd in Singapore. It takes about 30 minutes. It uses the Actions secret `LTA_DATAMALL_KEY`. Without the secret it uses an older data.gov.sg file with about 400 locations. `python3 scripts/fetch_stations.py` rebuilds the station list.

**Services:** BRouter (routes), OneMap (map), Photon (place search), data.gov.sg (weather). Search uses Photon because OneMap search now needs a login token, which a public page cannot keep secret.

## 中文

- 规划新加坡骑行路线，三种模式：允许走马路；不走马路，最快；不走马路，骑行道优先。
- 按设定的间隔安排自行车停车点，某一段超时会提醒。
- 显示路线经过区域的 NEA 降雨预报。
- 导出 GPX 和 KML，可导入 Google My Maps。
- 在浏览器中保存路线，可标注状态（新路线或已验证）和备注。只存于该设备，Safari 可能在 7 天未访问后清除。
- 地图可全屏显示，最近三次搜索可一键重跑。

**运行：** 执行 `npm run serve`，打开 http://localhost:8080。无需构建。

**测试：** `npm test` 运行单元测试。`npm run verify:stops -- --mutants` 用 147,620 种布局检查停车点算法。`.claude/skills/verify-cycling-planner` 在浏览器中操作真实应用。

**部署：** GitHub Pages 直接发布 `main` 分支（Settings → Pages → Deploy from a branch）。

**停车数据：** 工作流每月更新 `data/parking.json`，时间为 UTC 1 日 18:00，即新加坡时间 2 日 02:00，约需 30 分钟。使用 Actions secret `LTA_DATAMALL_KEY`。没有该密钥时，改用 data.gov.sg 的旧文件，约 400 个地点。`python3 scripts/fetch_stations.py` 可重建车站列表。

**外部服务：** BRouter（路线）、OneMap（地图）、Photon（地点搜索）、data.gov.sg（天气）。OneMap 搜索现在需要登录令牌，公开网页无法保密，因此改用 Photon。
