# 在线共读表象与隐私隔离（presence-sync）

## 职责 (Responsibilities)
维护多人同馆自习的「轻量化在线共读表象」：仅同步参与者的三维坐标、朝向、座位号、形象配置（`AvatarConfig`）、在读书名与剩余计时，提供同机多标签页 `BroadcastChannel` 通信与跨主机 WebSocket 广播，同时向用户透明展示实时抓包载荷与离线/在线一键隔离切换。

## 对应目录 (Corresponding Directories)
- `src/network/roomSync.ts`（客户端空间状态同步适配器）
- `server/ws-server.mjs`（轻量内存态 WebSocket 中继服务端）
- `src/components/DataBoundaryModal.tsx`（数据隐私边界与模式配置弹窗）
- `src/components/SeatDirectoryDrawer.tsx`（全馆座位及在线书友清单抽屉）

## 核心文件 (Core Files)
- `src/network/roomSync.ts`
- `server/ws-server.mjs`
- `src/components/DataBoundaryModal.tsx`
- `src/components/SeatDirectoryDrawer.tsx`

## 对外功能 (Public Features)
- **在线表象联机**：每 150ms 自动将本机轻量状态同步给同房间其余客户端，并在断开连接时指数/固定延迟重连。
- **同源多标签即开即同步**：未连入外部 WS 时仍可借助 `BroadcastChannel('reading-room-sync-v1')` 在浏览器多标签页间同馆联机。
- **纯离线本地模式（`offline-local`）**：一键断开发包器、广播离场包并清屏远端人物，彻底实现无网络请求的本地阅读。
- **数据边界透明检视**：`DataBoundaryModal` 实时显示最新一帧发包 JSON 预览，验证发包字段绝不含书本与笔记隐私。

## 关键数据结构 (Key Data Structures)
- `PresenceMode`：`'offline-local' | 'online-presence'`。
- `ReaderPeer`：线上同步的唯一载荷结构（仅含 `id`, `name`, `isBot`, `avatar`, `x`, `y`, `z`, `yaw`, `seatId`, `isSitting`, `isReading`, `bookTitle`, `bookColor`, `remainingSeconds`, `sessionTotalSeconds`）。
- `SyncStatus`：`'offline' | 'connecting' | 'ws-online' | 'local-broadcast'`。

## 主要接口 (Main Interfaces)
- `RoomSyncClient`：`start`、`setMode`、`publishState`、`dispose` 及对应事件回调 `SyncCallbacks`。
- `attachReadingRoomWs(wss)`：在任意 `WebSocketServer` 上挂载无状态的 `join`/`update`/`snapshot`/`peer_update`/`peer_leave` 消息路由。

## 与其他模块的业务关系 (Business Relationships with Other Modules)
- `App.tsx` 定时从 `scene-camera` 采集 `ReaderPeer` 状态交由 `RoomSyncClient` 发布，同时将收到的其他客户端状态回传给引擎渲染远端动漫人物。
- `desktop-runtime` 的生产服务与开发 WS 进程均直接复用 `attachReadingRoomWs`。

## 修改注意事项 (Notes on Modifications)
- **严防隐私字段渗透**：`RoomSyncClient` 的 `publishState` 允许通过的字段必须严格限定在当前 `ReaderPeer` 空间表象内，任何 PR 或修改若试图加入书本内容/进度/笔记字段均属于违反架构边界。
- **无状态中继约束**：`ws-server.mjs` 不得引入数据库持久化或写入玩家历史轨迹；掉线或切换模式为离线时必须在服务侧与客户端立刻清空对端映射表以免幽灵占座。

## 测试方式 (Testing Approach)
- 使用 Node `ws` 客户端连接测试脚本检验双客户端 `join` → `snapshot` → `update` → `peer_update` → 断开广播 `peer_leave` 全链路。
- 实测切入 `offline-local` 模式时前端清除所有远端 `RemotePeerEntry` 且 WS/BroadcastChannel 连接确已关闭。

## 当前已知问题 (Known Issues)
- 目前全局共享单一阅览室广播频道与 12 个实体座位，尚无多房间号（Room ID）路由划分；当并发在线人数超过 12 人时超出读者只能站立漫步观摩。
- 远端位置直接由客户端上报，无服务端反作弊或防恶意高频刷包限流逻辑。
