# 本地桌面运行时与服务分发（desktop-runtime）

## 职责 (Responsibilities)
提供一键启动独立桌面窗口的客户端运行容器、开发环境前后端并发调试编排、生产静态资源按需 Gzip 预缓存分发（优化 3D `.vrm` 与 `.glb` 下载耗时），以及通过运行时开关在「桌面本地硬盘库客户端」与「云端无状态纯中继服务」之间干净隔离。

## 对应目录 (Corresponding Directories)
- `server/prod-server.mjs`
- `scripts/client.mjs`
- `scripts/dev.mjs`
- 根目录 `启动本地客户端.cmd`、`vite.config.ts`

## 核心文件 (Core Files)
- `server/prod-server.mjs`
- `scripts/client.mjs`
- `scripts/dev.mjs`
- `scripts/cf-prepare.mjs`
- `启动本地客户端.cmd`
- `vite.config.ts`

## 对外功能 (Public Features)
- **独立无框桌面客户端**：双击 `启动本地客户端.cmd` 或执行 `npm run client`，若缺少 `dist/` 自动执行打包，再启动本地服务端并检测拉起 Microsoft Edge 或 Chrome `--app` 窗口（`--window-size=1420,900`），窗口关闭后自动退出后台进程。
- **高速静态分发**：`prod-server.mjs` 在首次请求静态文件时同步将其及 Level 6 Gzip 产物缓存于内存（校验文件 `mtimeMs` 自动失效刷新），按 `Accept-Encoding` 对 `.vrm`、`.glb`、`.js` 等大文件返回压缩流并携带 `Cache-Control`。
- **线上纯中继隔离运行**：当设置 `ONLINE_RELAY_ONLY=1` 或运行 `npm run online:relay` 时，完全禁用 `/api/vault/*` 并对任何磁盘读写请求返回 404 JSON 错误，保护线上部署端零持久化开销。
- **Cloudflare Workers 纯前端预览部署**：通过 `npm run cf:prepare` / `npm run cf:deploy` 调用 `scripts/cf-prepare.mjs` 将 `./dist` 装配为 Build Output Specification（`.cloudflare/output/v0`）并通过 `cf deploy --prebuilt` 推至 Workers Static Assets（`notFoundHandling: 'none'`，保持 `/api/vault/*` 返回 404 以便前端自动回退至浏览器 `IndexedDB`，同时不改动 `vite.config.ts` 以兼容本地桌面端）。

## 关键数据结构 (Key Data Structures)
- `staticAssetCache`（服务端文件内存缓存对象：`mtimeMs`、`raw`、`gzip`、`ext`）。
- 运行时环境变量：`PORT`、`WS_PORT`、`CLIENT_PORT`、`ONLINE_RELAY_ONLY`、`READING_VAULT_DIR`。

## 主要接口 (Main Interfaces)
- `startReadingRoomServer(options)`：配置 `{ port, host, relayOnly }` 启动集成了 Vault（可选）、Gzip 静态服务与 `/ws` WebSocket 服务的完整 HTTP 服务，返回 `{ server, wss, port }`。

## 与其他模块的业务关系 (Business Relationships with Other Modules)
- 在 `relayOnly: false` 模式下挂载 `local-storage` 的 `handleVaultRequest` 服务本地客户端。
- 无论何种模式均挂载 `presence-sync` 的 `attachReadingRoomWs`，并在 `/` 静态资源中投喂 `avatar-vrm` 与 `reading-experience` 的前端产物。

## 修改注意事项 (Notes on Modifications)
- **禁止破坏相对路径与防路径穿越**：静态路由解析保留 `path.normalize` 与 `../` 剥离，且未知路由回退至 `index.html`（但 `/api/vault*` 在禁用状态下必须精准返回 404 JSON 而不是回退到 `index.html`，否则前端 `detectLocalVault()` 会误判）。
- **静态资源刷新**：若修改了 `src/` 或重新生成了 `public/anime-avatars/*.vrm`，生产服务重启前必须先重新运行 `npm run build` 更新 `dist/`；`readCachedAsset` 仅根据文件修改时间戳判断缓存刷新，开发频繁改代码建议使用 `npm run dev` 热更新模式。
- **桌面窗环境隔离**：`client.mjs` 使用独立 `--user-data-dir` 存放于 `local-vault/.desktop-window`，避免污染用户主浏览器日常 Cookie 与扩展。

## 测试方式 (Testing Approach)
- 运行 `npm run online:relay` 并测试对 `/api/vault/ping` 请求必须返回 404，对 `Accept-Encoding: gzip` 请求 `.vrm`/`.glb` 必须返回 `Content-Encoding: gzip` 及预期压缩后字节数。
- 检验 `npm run build` 后启动 `node server/prod-server.mjs` 首屏及核心静态文件均返回 `200`。

## 当前已知问题 (Known Issues)
- 桌面窗拉起依赖 Windows 本机已安装的 Microsoft Edge 或 Chrome；非 Windows 平台或精简环境需在打印入口 URL 后手动打开浏览器访问。
- `staticAssetCache` 全量常驻节点进程内存，当前项目静态文件体积有限（全部前端 + VRM 模型约十几 MB）完全可控，未来若增加超大资源包需考虑改为 LRU 缓存或流式压缩。
