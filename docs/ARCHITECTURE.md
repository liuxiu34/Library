# 系统架构设计（ARCHITECTURE.md）

> 本文档描述「静阅云馆」的系统分层、数据流、状态边界、资产优化与关键架构原因。函数签名、精确行号与文件引用关系请通过 `RepoMap MCP` 实时检索，不在本文档做静态清单。

---

## 1. 总体架构概述

系统分为 **表现与交互层（React HUD + Three.js 引擎）**、**本地持久化层（Local-First Storage）** 与 **轻量并发与分发层（Node HTTP + Gzip + WebSocket Relay）** 三部分，彻底将「高体积/强隐私的个人阅读数据」与「低体积/易失的共读空间状态」物理隔离：

```mermaid
flowchart LR
    subgraph Browser["客户端 / 桌面 App Shell (src/)"]
        UI["React HUD & 阅读弹窗<br/>App.tsx / components/"]
        Engine["3D 场景与角色引擎<br/>ReadingRoomEngine / avatarBuilder / deskBookBuilder"]
        SyncClient["空间表象同步<br/>RoomSyncClient (BroadcastChannel + WS)"]
        LocalDb["统一本地存储适配<br/>bookDb.ts (REST 探测 + IndexedDB 回退)"]
    end

    subgraph LocalOrRelay["Node 服务进程 (server/)"]
        Static["prod-server.mjs<br/>Gzip 内存缓存静态分发 + VRM/GLB"]
        Vault["local-vault.mjs<br/>可选本地磁盘 REST (/api/vault/*)"]
        WS["ws-server.mjs<br/>纯内存态 /ws 空间广播中继"]
    end

    Disk[("./local-vault/<br/>books / notes / progress / profile")]
    IDB[("Browser IndexedDB<br/>reading-room-books-db")]

    UI <--> Engine
    UI <--> LocalDb
    Engine --> SyncClient
    LocalDb -->|"桌面本地模式"| Vault
    Vault --> Disk
    LocalDb -->|"纯在线 Web 模式"| IDB
    SyncClient <-->|"仅传输 ReaderPeer 坐标/座位/书名"| WS
    Engine -->|"按优先级队列请求 .vrm / .glb"| Static
```

---

## 2. 前端架构（Frontend Architecture）

前端由单根状态容器 `src/App.tsx` 统筹 React 界面与独立的 Three.js 渲染实例 `ReadingRoomEngine`，遵循 **UI 控制状态在 React、60fps 帧状态在 Three.js 引擎** 的职责分离原则：
- **React 层**：管理用户登录名与 `AvatarConfig`、当前本地书架与进度缓存、限时阅读倒计时、`readingMode`（`'none' | 'desk' | 'full'`）切换、半沉浸参数（纸色、对比度、字号、书幅、倾角与阅读「方案」保存/默认复用）、一二级阅读 HUD 菜单（含读书 10 秒自动收起 / 一键沉浸 / 底部静止 2 秒唤出与对称圆环状态），以及按需挂载的定制/书架/全沉浸/边界查看弹窗。通过 `LibrarySplashOverlay` 播放 5.6 秒飞书开屏动画并结合 `subscribeAvatarLoading` 承接后台 3D 模型并发预取与非阻塞流式加载。
- **Three.js 场景与输入子系统**：`ReadingRoomEngine` 封装 `PerspectiveCamera`、`WebGLRenderer`（ACES Filmic 色调映射 + PCF 软阴影 + `RoomEnvironment` PMREM 环境反射）、碰撞体积、过道寻路图与鼠标键盘事件；支持全景俯瞰、第三人称弹簧臂避障、默认免锁鼠的第一人称，以及桌面阅读 `desk-reading` 四种视角状态平滑插值。
- **半沉浸实体书驱动**：React 通过受控参数驱动引擎的 `updateDeskBook()`，引擎内部 `deskBookBuilder` 负责文本测宽分页、CanvasTexture 重绘及帧循环中的 3D 翻页顶点变形 `animateDeskBookRig()`；3D 书页点击事件通过 `onDeskBookAction` 回调通知 React 状态前进/后退一跨页。

---

## 3. 后端与运行时架构（Backend Architecture）

后端无重型数据库或第三方后端框架，仅依赖原生 `node:http` 与 `ws` 库构建，包含两个可正交开关的能力面：
1. **本地硬盘书库服务（`server/local-vault.mjs`）**：当未设置 `ONLINE_RELAY_ONLY=1` 时挂接在 `/api/vault/*` 路径下，直接以 `fs` 在 `./local-vault/` 管理书籍元数据 JSON、壁纸原图二进制文件、个人笔记 JSON、阅读进度 JSON 与本地用户画像 JSON，防止壁纸体积膨胀撑爆浏览器存储配额。
2. **空间状态广播与静态分发服务（`server/ws-server.mjs` & `server/prod-server.mjs`）**：
   - `ws-server.mjs` 在内存中维护 `clients` Map，连接断开即清理状态并广播 `peer_leave`，不落盘任何消息。
   - `prod-server.mjs` 对 `dist/` 产物建立内存缓存，按客户端 `Accept-Encoding` 对 `.vrm`、`.glb`、`.js` 等大资产返回级别 6 的预压缩 Gzip 响应，并配置差异化 `Cache-Control`。

---

## 4. 状态管理与数据流（State & Data Flow）

1. **个人资料、换装与阅读方案状态流**：启动时优先尝试从 `/api/vault/profile` 恢复（若无则读取 `localStorage`），待磁盘首帧拉取完成后再启用双写保护，避免覆盖磁盘既有 `profile.json`（含昵称、`AvatarConfig` 及 `deskSchemes` / `defaultSchemeId`）；变更 `AvatarConfig` 时先做 `normalizeAvatarConfig` 校验，再通过 `applyAvatarCustomization()` 按最小变更路径更新 3D 人物；应用阅读方案时同步还原视角朝向、远近、倾角、书幅及排版参数。
2. **书籍与壁纸存储流**：导入 `.txt`/`.md` 经 `decodeSmartText()` 智能转码并按章节/字数切分，图片经 `processWallpaperFile()` 压缩为 `image/webp`（或保留原图）；`saveBook()` 根据 `detectLocalVault()` 结果决定先逐张 `PUT` 壁纸到磁盘再写 `meta.json`，或直接写入浏览器 IndexedDB。
3. **阅读进度同步流**：不论处于「半沉浸桌面视角」还是「全沉浸大窗」，阅读期间每 5 秒及切页/离座时都会同步触发 `onProgressUpdate()` 将章节、壁纸序号与累计秒数存入本地存储。
4. **在线共读表象流**：`App.tsx` 每 150ms 采集引擎轻量 `ReaderPeer` 快照，交由 `RoomSyncClient` 经 `BroadcastChannel` 与 WebSocket 发往同馆其他客户端。在线切为 `offline-local` 时即刻清场断网。

---

## 5. 离线 3D 资产与性能管线（Offline Assets Pipeline）

为避免运行时实时拉取外部 CDN 或解析过大资产导致卡顿，所有 3D 人物与动画均经 `scripts/` 脚本离线预处理后放入 `public/anime-avatars/`：
1. **服装网格改造**：[optimize-vroid.py](file:///d:/BaiduNetdiskDownload/heima-ziliao/agent/Library/scripts/optimize-vroid.py) 从 VRoid CC0 原模中删除女生半裙/连衣裙，拆分并轻度扩展下半身网格为独立长裤材质，同时保留一个剥离服装与冗余面部网格的纯长发供体（`female_longhair.vrm`）。
2. **Morph 与贴图压缩**：仅保留实际使用的 4 组表情（`neutral` / `blink` / `fun` / `joy`），替换超大无用内置 `Thumbnail`，将法线与漫反射贴图重编码为 WebP，并对整个 glTF JSON/BIN 执行未引用访问器与缓冲区垃圾回收（GC）。
3. **骨骼动画裁剪与增量重定向**：[prune-animations.py](file:///d:/BaiduNetdiskDownload/heima-ziliao/agent/Library/scripts/prune-animations.py) 从 Quaternius 动画库仅提取必需的 5 段动画（剥离无关网格）产出 ~630 KB 的 `reading-animations.glb`；前端通过 [vrmAnimation.ts](file:///d:/BaiduNetdiskDownload/heima-ziliao/agent/Library/src/avatar/vrmAnimation.ts) 基于 `A_TPose` 参考姿势进行世界空间旋转增量重定向，配合优先级错峰队列避免开屏阻塞。

---

## 6. 核心模块业务协作关系

- `scene-camera` 持有画布与主循环，托管 `avatar-vrm` 产出的人物实例，并在处于 `desk-reading` 时协同 `reading-experience` 的 3D 书本实例；
- `reading-experience` 从 `local-storage` 读写正文、壁纸与笔记，向 `scene-camera` 汇报正在阅读的书名/封面色与计时状态；
- `scene-camera` 将本机玩家的坐标、朝向、座位与轻量阅读状态暴露给 `presence-sync` 对外广播，同时接收远端书友更新渲染其它人物；
- `desktop-runtime` 为以上所有层提供静态资产 Gzip 分发、WebSocket 宿主、本地文件系统接口挂载、纯中继隔离运行环境，以及面向前端调试的 Cloudflare Workers Static Assets 预览打包流水线（`scripts/cf-prepare.mjs`）。

---

## 7. 关键架构约束与演进原则

- **严禁代码与文档混淆**：跨模块源码依赖与具体函数调用追踪全部通过 `RepoMap MCP` 工具（`trace`、`impact`）获取；架构文档不抄录代码片段或维护逐行实现说明。
- **双模式兼容不可破坏**：所有 `bookDb.ts` 新增数据类型必须同时实现 `local-disk` REST 分支与 `browser-indexeddb` 分支，确保离线客户端与线上纯静态 Web Relay 行为一致。
- **主线程渲染帧预算保护**：向 3D 场景新增任何大型模型或高分辨率动态贴图时，必须沿用缓存与异步队列错峰思路，避免同期阻塞渲染首帧。
