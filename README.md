# Timefall · 时间雨 | CF-Server-Monitor

![TIMEFALL · 雨天首页](preview.png)

Timefall 是一款为 [CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor) 打造的《死亡搁浅》风格沉浸式监控主题。直接使用原 Worker、D1 与探针，无需修改服务或重新部署。

## Timefall 的其他探针版本

- [Komari 版](https://github.com/sanqixy-sudo/komari-theme-timefall) 是 Timefall 最早发布的版本。通过「主题管理」上传 ZIP 安装，可查看 30 天可用率和多线路 Ping 历史。
- [极简探针 Monitor 版](https://github.com/sanqixy-sudo/monitor-theme-timefall) 支持在 Hub 后台从 GitHub 安装，可查看三网延迟与丢包、月度流量和到期时间。[在线预览（Monitor 官方主题库）](https://timefall.monitor-themes.pages.dev/)

## 安装

在管理后台打开外观设置，把以下地址粘贴到第三方主题 URL，预览并保存。

```text
https://github.com/sanqixy-sudo/cf-server-monitor-theme-timefall/tree/dist
```

`dist` 分支只含 `index.html` 和 `assets/`。如需固定版本，把地址末尾的 `dist` 换为该分支的完整提交 SHA。管理入口仍为 `/admin#/admin`，清空第三方主题地址即可切回内置前端。可在 [Releases](https://github.com/sanqixy-sudo/cf-server-monitor-theme-timefall/releases/latest) 下载构建备份。直接安装使用上面的链接。适配基准为 Workers 2.8.8 Beta3。

## CF 适配

- Vue 3 与 Vue Router 管理页面路由及连接提示，Timefall 用 Canvas 和原生 DOM 绘图。遵守私有站、JWT、Turnstile 和后台 WebSocket 超时设置。首页为 `/#/`，详情可以通过 `/#/server/<id>` 分享。
- 常规首页只读一次配置和列表，增量推送每秒合并显示。点开抽屉复用当前连接，直达详情单独订阅该节点。页面隐藏时断开，恢复前台时刷新。全站吞吐山脊从打开页面开始累积，最多保留 30 分钟。
- 三网卡片复用列表窗口。需要原面板开启三网详情并已有采样。详情中的 Ping 和资源曲线共用一次历史请求，匿名用户最长 24 小时，登录后最长 7 天。全站显示实时在线率。
- 站名、背景和默认语言沿用后台设置，主题个性化配置保存到 `theme_options.timefall`。壁纸及音乐默认本地加载。使用外部直链时请在后台 CSP 静态资源中允许对应来源，内置外链模式用到 `https://cdn.nodeimage.com` 和 `https://cdn.jsdelivr.net`。
- CF 公开接口返回 IPv4 / IPv6 可达标记，主题据此显示协议支持。城市匹配使用地区、名称、分组和标签，不查询访客 IP。

## 可选的独立静态部署

官方 Worker 主题模式可跳过本节。自建静态站可通过仓库 Secrets 设置 `API_BASE`、`TITLE`、`BACKGROUND_IMAGE`、`CSP_API` 和 `CSP_STATIC`。多个 API 地址用英文逗号分隔，每个 Worker 的 `CORS_ALLOWED_ORIGINS` 需列出前端 origin。独立部署优先用于公开站点。私有站建议使用同源 Worker 主题模式，跨域不能共享原站的登录存储。

推送 main 或手动运行 Actions 会追加构建到 dist 分支。请允许工作流写入 contents。若用 Pages，可选择 dist 分支根目录作为来源。

## 画面与操作

- 首页有晴天山谷和时间雨海岸，支持节点连线进场、自动或手动切换天气、背景音乐、本地兜底与自定义歌单。浏览器限制自动播放时，可点底栏音乐按钮。
- 地图保留细点阵和聚合缩放。移动端可以按洲筛选、点国家平滑放大，再从列表进入节点。底栏可在概览、地图、流量、服务器之间切换。
- 服务器支持分组、搜索、状态筛选、排序、卡片与列表视图。历史图表支持多时间段、图形切换和联动读数。手机松手后读数保留 1 秒，滚动即收起。
- 界面支持简体中文、繁體中文和 English。站长登录原面板后返回首页，通过底栏调节图标或手机「更多」打开主题设置。设置表单使用中文。

## 城市定位

7,894 条坐标记录按地区加载，包含同名候选。主题根据地区和节点公开信息识别城市及机房代码，比如 `DMIT-LAX`、`DE-NBG-01`。能确认国家时，`US-01` 这类无城市线索的名称会保留国家近似位置。位置代表城市或网络出口，不能保证是机房物理地址。

站长可在节点详情中点「修改位置」，搜索城市、确认行政区或直接填经纬度，预览后保存。访客无需登录即可在公开站点看见已共享的位置。手动指定优先，可点「恢复自动」。共享位置属于公开主题设置，请勿填写敏感信息。将节点转为隐藏前，建议先清除公开位置。

## 截图

![全球点阵地图](docs/map.png)

![服务器总览](docs/servers.png)

<img src="docs/mobile.png" width="340" alt="移动端地图">

## 开发与许可

使用 Node.js 24 和 npm。执行 `npm ci` 后，可用 `npm run dev -- --open /?demo` 查看演示数据。在 `.env.local` 中设置 `VITE_API_TARGET` 可对接测试面板。运行 `npm test` 和 `npm run package` 进行测试与打包。开发时请使用独立测试站点。

本项目基于 [Meridian](https://github.com/Dokoyamo-Lisa/Meridian) 和 [Timefall for Komari](https://github.com/sanqixy-sudo/komari-theme-timefall) 移植，遵循 [AGPL-3.0](LICENSE)。地理数据和素材来源见 [DATA.md](DATA.md)。
