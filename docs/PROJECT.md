# 静阅云馆 · 3D 在线阅览室（PROJECT.md）

> 本文档为 AI 维护会话的根上下文入口，描述业务目标、技术栈、模块划分、运行边界与研发规范。**一切代码符号位置、类/函数定义、调用链与修改影响范围均通过 `RepoMap MCP`（`search`、`map`、`trace`、`impact`、`context`）实时获取**，本文档不承载代码快照或手工调用图。

---

## 1. 项目定位与核心解决的问题

**静阅云馆**是一个采用 **Local-First（本地优先）** 架构的 3D 沉浸式共读阅览室应用：
1. **解决重体积个人书籍与壁纸的存储成本与隐私问题**：用户导入的电子书文本（支持 GB18030 / UTF-8）及每本书附带的多张高清壁纸原图体积较大，全部保留在本地桌面端 `./local-vault/` 目录或浏览器 `IndexedDB`，线上服务端**零存储**业务书本、笔记与阅读进度。
2. **解决传统 3D 网页端操控别扭与阅读孤立感**：
   - 提供「全景俯瞰自动走入空座」「防遮挡第三人称」「默认免锁鼠优化第一人称」「半沉浸桌面 3D 真书视角」四套视角；
   - 让个人在本地看书、做笔记的同时，可通过轻量 WebSocket 表象看到同馆其他读者的实时座位、限时倒计时与动漫人物动作。
3. **统一可定制的动漫人物视觉体系**：男女模型锁定基准比例（男 `1.74m` / 女 `1.62m`），只开放发型/发色、肤色、瞳色、表情、眼镜、上装与配色定制；女生所有外观均统一改造为裤装，人物动作通过 VRM 骨骼重定向驱动，避免僵硬机械感。

---

## 2. 当前主要功能清单

- **3D 物理光影图书馆场景**：木质书桌、书架书脊 `InstancedMesh`、绿罩台灯（占用即亮灯）、陶瓷茶杯、桌面软垫、12 个座位（`A1–A4`、`B1–B4`、`W1–W4`）、可用状态发光地圈，以及北侧落地窗外 2560×854 风格化 3D 动漫海景全景贴图。
- **四模式摄影机与自动过道寻路**：基于桌椅碰撞盒的过道节点最短路径计算；室内横梁下无遮挡全景俯瞰；第三人称弹簧臂防穿墙；第一人称默认免锁鼠且支持 `F` 键切锁鼠。
- **半沉浸 × 全沉浸双阅读体验**：
  - 点击「开始读书」默认进入**半沉浸桌面真书视角**：相机滑至橡木桌前阅读带无缝中缝书脊、`1.5×` 超采样字体与 3D 柔性弯曲翻页动画的双面实体书（支持 `15°–75°` 书架倾角调节，默认 `60°`），提供左/右键拖拽环顾书友、滚轮联动距离与视幅大小、三档抗眩纸色与 90%–130% 对比度调节、一二级分组阅读菜单（含阅读「方案」保存/应用/默认复用，记录拖拽朝向与倾角排版参数）、读书 10 秒自动收起 / 「一键沉浸」与底部静止停留 2 秒唤出、对称圆环状态与倒计时，以及人物 3D 眼镜 + 镜框边缘叠加视图。
  - 可随时切换**全沉浸阅读弹窗**，支持全屏正文/多壁纸画廊翻页、书摘笔记管理与 Markdown 导出；另有坐下限时倒计时（1/10/25/45 分钟），超时自动存进度并释放座位。
- **动漫 VRM 人物系统、开屏动画与轻量离线资产**：内置 6 套优化后的男女 VRM 角色模型（含 4 套全裤装女生模型）+ 1 个纯长直发供体模型 + Quaternius CC0 精简骨骼动画库（`reading-animations.glb`），配合 5.6 秒「群书化翼飞舞」开屏动画与前端并发预取/优先级解析队列（及服务端 Gzip 缓存）实现顺滑入馆体验。
- **双端运行与离线切换**：本地桌面独立窗口（Edge/Chrome `--app` 模式）直连本地磁盘存储；可无缝切换为无服务端存储的 `online:relay` 联机 Web 中继，或离线零发包单机客户端。

---

## 3. 技术栈

| 层级 | 核心技术与依赖 |
| --- | --- |
| 前端框架 | React `19.1`、TypeScript `5.8`（严格模式）、Vite `6.x` |
| 3D 与角色渲染 | Three.js `0.187`（含 `RoomEnvironment` IBL、`RoundedBoxGeometry`）、`@pixiv/three-vrm` `^3.6.0` |
| 本地持久化 | Node REST 文件存储（`./local-vault/`） + 浏览器 `IndexedDB`（自动探测与无感回退） |
| 在线状态同步 | `ws` `^8.23`（WebSocket 空间广播）+ 同源 `BroadcastChannel` |
| 桌面端与资产管线 | Node ESM 原生 HTTP/Static Server（含 Gzip 内存缓存）、Edge/Chrome App Shell、Python 3 + `Pillow` 资产处理脚本 |
| 图标 UI | `lucide-react` `^1.81` |

---

## 4. 目录结构与前后端入口

### 顶层目录
- `src/`：前端应用源码（3D 引擎、VRM 重定向器、UI 弹窗、本地存储适配、空间同步客户端）。
- `server/`：本地磁盘书库 REST 服务（`local-vault.mjs`）、WebSocket 状态广播（`ws-server.mjs`）及带 Gzip 缓存的生产静态服务（`prod-server.mjs`）。
- `scripts/`：桌面客户端拉起脚本（`client.mjs`）、并发开发启动脚本（`dev.mjs`）、Cloudflare 预览构建装配脚本（`cf-prepare.mjs`）、离线 VRM 模型与动画加工工具（`optimize-vroid.py`、`prune-animations.py`）。
- `public/anime-avatars/`：离线编译后直接随静态资源分发的优化 `.vrm` 模型、`reading-animations.glb` 与 CC0 许可文件 `LICENSE_CC0.txt`。
- `local-vault/`：运行时自动生成的本地磁盘书库、笔记、进度与桌面浏览器 App Profile 目录（已被 `.gitignore` 忽略）。
- `docs/` 与 `.context/`：AI 长期项目上下文文档与模块索引。

### 入口文件
- **前端 HTML 入口**：`index.html` → `src/main.tsx` → `src/App.tsx`
- **本地开发组合入口**：`scripts/dev.mjs`（并发拉起 Vite `5173` 与 `server/ws-server.mjs` `3001`）
- **本地桌面客户端入口**：`启动本地客户端.cmd` → `scripts/client.mjs` → `server/prod-server.mjs`（默认监听 `127.0.0.1:4173` 并写入 `./local-vault/`）
- **线上纯中继服务入口**：`server/prod-server.mjs` 配合环境变量 `ONLINE_RELAY_ONLY=1`

---

## 5. 数据存储与接口格式

### 存储策略（Local-First 双层后端）
- 运行桌面客户端或本地完整服务端时，`detectLocalVault()` 请求 `/api/vault/ping` 成功即采用 **`local-disk`** 模式，在 `./local-vault/` 按 `books/<id>/meta.json`、`books/<id>/wallpapers/*`、`notes/<bookId>.json`、`progress/<bookId>.json`、`profile.json`（含个人形象及已保存的桌面阅读方案 `deskSchemes` / `defaultSchemeId`）落盘；
- 纯 Web 访问或云端中继模式下 `/api/vault/*` 不可用（或返回 404），前端无感降级到浏览器 **`browser-indexeddb`**（库名 `reading-room-books-db` v2，包含 `books`、`progress`、`notes` 三个 ObjectStore）。

### 接口协议
1. **本地 Vault REST API（`/api/vault/*`）**：仅当 `ONLINE_RELAY_ONLY !== '1'` 时挂载，采用 JSON 与二进制流（壁纸 `PUT`/`GET`）；路径前缀含路径清洗校验 `safeId()`。
2. **在线共读 WebSocket API（`/ws`）**：JSON 报文 `{ type: 'join' | 'update' | 'snapshot' | 'peer_update' | 'peer_leave', ... }`，载荷仅携带轻量 `ReaderPeer` 空间状态；当用户切至「纯离线本地模式」时彻底销毁 WebSocket 与 `BroadcastChannel`。

---

## 6. 核心业务模块划分

详细契约与修改注意事项见各模块文档（`docs/modules/<module>.md`），功能速查见 `.context/module-index.md`：

1. **`scene-camera`（3D 阅览室场景与视角控制）**：房间物理渲染构建、座位状态高亮、碰撞避障与过道寻路、四视角相机插值。
2. **`avatar-vrm`（动漫人物与骨骼动画）**：VRoid 裤装资产、VRM 解析优先队列、Quaternius CC0 骨骼四元数增量重定向、`AnimationMixer` 动作混合与外观换装。
3. **`reading-experience`（半沉浸 / 全沉浸阅读体验）**：桌面 3D 翻页实体书渲染与分页排版、半沉浸 HUD 与镜框叠加、全沉浸弹窗、笔记与定时音效。
4. **`local-storage`（本地书库与数据持久化）**：本地磁盘 Vault / IndexedDB 双端统一封装、智能编码解码、章回切分与壁纸压缩预处理。
5. **`presence-sync`（在线共读表象与隐私隔离）**：`RoomSyncClient` 双通道传输、`/ws` 内存广播中继与传输数据边界检查弹窗。
6. **`desktop-runtime`（桌面壳与分发服务）**：本地客户端自启动脚本、静态资产预缓存 + Gzip 压缩、生产与中继运行模式开关。

---

## 7. 启动、构建与验证

| 用途 | 命令 |
| --- | --- |
| 本地桌面客户端（含本地硬盘书库） | `npm run client` 或双击 `启动本地客户端.cmd` |
| 开发调试（Vite + WS 后端并发） | `npm run dev` |
| TypeScript 类型校验与生产打包 | `npm run build`（即 `tsc -b && vite build`） |
| 本地生产服务（含 Gzip 与 Vault） | `npm run preview` |
| 纯在线中继服务（禁用磁盘接口） | `npm run online:relay` |
| 前端预览部署至 Cloudflare Workers | `npm run cf:deploy`（依赖 `cf auth login` 授权） |
| 离线重生成 VRM 与动画资产 | `python scripts/optimize-vroid.py` 与 `python scripts/prune-animations.py` |

**当前验证与同步基线**：项目尚无独立的 `npm test` 框架，每次改动后必须保证 `npm run build` 零错误通过，并执行 `npm run cf:deploy` 同步更新至 Cloudflare Workers 线上预览（`https://reading-room.gutierrezeric9736.workers.dev`），同时保持本地桌面端（`npm run client`）双端兼容；另可针对三维书本朝向/分页与 VRM 重定向使用 Node ESM 验证脚本及服务端 HTTP/WS 接口探测做回归确认。

---

## 8. 重要开发约束与 RepoMap MCP 使用原则

1. **严守 Local-First 隐私边界**：任何情况下严禁把书籍正文、`BookWallpaper` 二进制/URL、`ReadingNote` 或 `ReadingProgress` 写入 `ReaderPeer` 状态或发往 WebSocket 中继。
2. **模型固定边界**：男女模型基准高度锁定（男 `1.74m` / 女 `1.62m`），禁止增加修改骨骼体型比例的接口；所有女生模型保持裤装拓扑，禁止退回裙装。
3. **双端兼容与改动必同步 Cloudflare**：任何前端或 3D 场景改动均须保留本地桌面端（`npm run client` / `vite.config.ts` 代理）兼容，并在验证构建通过后常规执行 `npm run cf:deploy` 同步至 Cloudflare Workers。
4. **代码事实全权委派给 `RepoMap MCP`**：
   - **禁止**在本项目手工创建或维护 `repo-map.md`、`dependency-map.md` 或全量函数调用图；
   - 查找某个功能或符号在哪一行、追踪函数上下游调用链、修改公共接口前确认影响面时，**必须优先调用 `RepoMap MCP` 工具**（`search`、`context`、`trace`、`impact`、`map`）；
   - 本文档及 `docs/` 仅记录业务语义、系统边界、架构决策原因与修改约束；若文档表述与实际源码不一致，**以实际源码（通过 RepoMap MCP 验证）为准**，并在任务完成后同步纠偏相关模块文档。
