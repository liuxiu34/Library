# 静阅云馆 · 3D 阅览室（本地内核 × 在线表象）

采用 **Local-First（本地优先）** 架构的 3D 沉浸式在线阅览室原型：
- **本地客户端 / 本地内核**：导入的书籍正文、多张高清插图/壁纸、读书笔记、阅读进度与角色外观 **100% 存储在用户电脑磁盘（`./local-vault/`）或浏览器本地库（IndexedDB）**，支持完全离线阅读。
- **在线版本 / 在线共读表象**：云端与 WebSocket 服务端仅做轻量化空间状态中继（同步三维坐标、座位占用、角色外观参数、书名标题与剩余计时），**绝不上传任何书本内容、壁纸原图、笔记或阅读进度**。

---

## 核心特性

### 1. 四模式 3D 视角与「半沉浸 / 全沉浸」双阅读体验
- **全景找座（`overview`，快捷键 `1` / `Tab`）**：入馆配有 5.6 秒「群书化翼飞舞」开屏动画缓冲模型加载；进入后在室内横梁下俯瞰全厅 12 个座位（`A1–A4`、`B1–B4`、`W1–W4`）与北窗外风格化动漫海景，绿色发光地圈标识空座；点击任意空座自动沿过道避障寻路走过去并落座。
- **第三人称跟拍（`third-person`，快捷键 `2`）**：含射线防遮挡弹簧臂（贴近书架或桌壁自动前移防穿模），支持 `WASD` 漫步、右键/长按拖拽旋转与滚轮缩放。
- **优化第一人称（`first-person`，快捷键 `3`）**：**默认免锁鼠**（左键仍可直接点空座与读者，右键拖拽转向），支持沿桌边平滑滑动碰撞；可按 `F` 随时切换锁定鼠标沉浸浏览。
- **半沉浸桌面真书视角（`desk-reading`，点「开始读书」默认进入）**：
  - 镜头平滑滑向橡木桌面，在可调倾角（`15°–75°`，默认 `60°`）木质书架上展开带无缝书脊、立体弯页、书头布、红丝带书签及 `1.5×` 超采样高对比动态双页排版贴图（物理 `1536×2040` CanvasTexture）的 3D 实体书，支持 **3D 柔性弯曲仿真翻页动画**。
  - **交互与沉浸控制**：左键直接点击 3D 左/右书页或按 `←`/`→` 翻页；左/右键拖拽可在座位上左右转头环顾同馆书友（按 `R` 或点「回正看书」复位）；底部采用**一二级分组阅读菜单**（「视角 / 排版 / 方案 / 笔记」），支持将拖拽朝向、距离、倾角、书幅、字号、纸色、对比度与镜框保存为「方案」一键应用或设为默认；进入读书 10 秒无底栏交互或点击「一键沉浸」后，顶/底栏自动收起且左上角在线人数与右上角倒计时对称收束为双圆环，鼠标在底部菜单原位静止停留 2 秒不动即可重新唤出。
- **全沉浸独立阅读窗口**：在半沉浸桌面栏点击 **「全沉浸阅读」** 可切换为独立全屏读书弹窗（完整文字流/壁纸画廊模式与 Markdown 笔记导出），顶部支持一键 **「桌面半沉浸」** 无缝切回 3D 桌面。

### 2. 动漫风格 VRM 人物、全裤装改造与自然骨骼动画
- **固定身形 × 外观定制**：男生基准身高 `1.74m`、女生基准身高 `1.62m`，开放发型/发色、肤色、瞳色、表情、眼镜、上装款式与配色定制。
- **女生全裤装化**：4 套女生可选套装（`female_uniform`、`female_casual`、`female_sporty`、`female_twintail`）全部移除裙摆网格并重拓扑为长裤，长直发素材另单独拆分为纯发型供体 `female_longhair.vrm`。
- **骨骼动画重定向**：引入精简 Quaternius CC0 人型动作集 `reading-animations.glb`（`A_TPose`、`Idle_Loop`、`Walk_Loop`、`Walk_Formal_Loop`、`Sitting_Idle_Loop`），通过 [vrmAnimation.ts](src/avatar/vrmAnimation.ts) 将含肩部、手腕及全部指骨的 159 通道动画重定向到 VRM 规范骨骼，配合 `THREE.AnimationMixer` 交叉淡入淡出及入座大腿/椅面高度对齐，消除机械手脚感。

### 3. 加载性能与传输优化
- **离线模型减负**：[optimize-vroid.py](scripts/optimize-vroid.py) 裁剪掉未使用的嘴型/夸张表情 morph targets 与冗余内置大图缩略图、对未引用二进制块进行 GC 并将贴图优化打包为 WebP（模型体积由原 `4.4–5.5 MB` 降至 `1.40–2.45 MB`）。
- **静态资源 Gzip 与缓存**：[prod-server.mjs](server/prod-server.mjs) 对 `.vrm`、`.glb`、`.js`、`.css` 等预缓存并按请求开启 Gzip 压缩（如 `female_uniform.vrm` 实际传输约 ~927 KB、`reading-animations.glb` 约 ~232 KB）。
- **前端优先级排队解析**：[avatarBuilder.ts](src/scene/avatarBuilder.ts) 让本地主角（`priority=0`）优先加载，AI 书友（`priority=10`）逐帧错峰解析，保证进场交互与渲染零卡顿。

---

## 快速启动

### 1. 启动本地桌面客户端（推荐）
- Windows 用户可直接双击根目录下的 **`启动本地客户端.cmd`**，或在终端执行：
  ```bash
  npm run client
  ```
- 自动挂载本地硬盘书库（`./local-vault/`）并拉起独立窗口；支持纯离线阅读，也可在顶部「在线/离线切换」中连入 WebSocket 联机房间。

### 2. 开发调试 / 本地服务预览 / 纯在线中继部署
- **开发模式**（同时启动 Vite 与 WebSocket 服务）：
  ```bash
  npm run dev
  ```
- **构建并在本地提供 Gzip 静态与库存储服务**（默认监听 `http://127.0.0.1:4173`）：
  ```bash
  npm run build
  npm run preview
  ```
- **纯在线版中继服务端**（禁用 `/api/vault` 磁盘读写，书本/笔记/进度全存各自浏览器 IndexedDB）：
  ```bash
  npm run build
  npm run online:relay
  ```
- **前端预览部署到 Cloudflare Workers**（纯静态托管模式，先通过 `cf auth login` 授权后执行）：
  ```bash
  npm run cf:deploy
  ```

---

## 快捷键与操作速查

| 操作 / 按键 | 说明 |
| --- | --- |
| `左键单击` 空座 / 书友 | 自动走过去入座 / 查看对方当前读物与倒计时 |
| `WASD` | 行走移动（第三人称 / 第一人称） |
| `E` | 就近入座 / 离座起身 |
| `1` / `2` / `3` 或 `V` / `Tab` | 切换俯瞰、第三人称、第一人称视角 |
| `F` | 第一人称下开关指针锁鼠 |
| `←` / `→` 或点击 3D 左右书页 | 阅读状态下向前 / 向后翻页（带 3D 翻页动画） |
| `鼠标拖拽` / `滚轮` / `R` | 半沉浸阅读时调整观看朝向 / 拉近推远缩放 / 回正看书（可在「方案」中连同倾角排版一并保存复用） |
| `10 秒无操作` / `一键沉浸` | 阅读状态下自动收起顶底栏仅保留对称圆环，鼠标停在底部原位 2 秒不动重新唤出 |

---

## 项目目录概览

```text
├── scripts/
│   ├── client.mjs              # 本地桌面窗口启动器（带 Edge App 模式与本地服务守护）
│   ├── cf-prepare.mjs          # 将 dist/ 组装为 Cloudflare Workers Static Assets 产物
│   ├── dev.mjs                 # 开发环境并发启动 Vite 与 WS 中继
│   ├── optimize-vroid.py       # VRM 裤装拆分改造、Morph 裁剪、WebP 贴图压缩与 GC
│   └── prune-animations.py     # 从 Quaternius CC0 动画库裁剪并重打包 reading-animations.glb
├── server/
│   ├── local-vault.mjs         # ./local-vault/ 本地磁盘书库、壁纸、笔记与进度 REST 接口
│   ├── prod-server.mjs         # 带 Gzip 内存缓存的生产静态服务 + WS + 可选中继隔离
│   └── ws-server.mjs           # 多端空间状态、座位与计时 WebSocket 广播服务
├── public/anime-avatars/       # 离线 VRM 角色资产、reading-animations.glb 与 CC0 许可声明
└── src/
    ├── App.tsx                 # 应用主状态、半沉浸/全沉浸阅读调度与 HUD
    ├── avatar/vrmAnimation.ts  # VRM 骨骼动画四元数增量重定向器
    ├── components/             # 书架、半沉浸桌面 HUD、全沉浸阅读器、换装定制、数据边界说明等弹窗
    ├── data/                   # 预设角色、书目示例与阅览室座位/碰撞布局
    ├── network/roomSync.ts     # 本地 BroadcastChannel + 在线 WebSocket 同步客户端
    ├── scene/
    │   ├── avatarBuilder.ts    # VRM 加载队列、换装着色、Mixed 动画控制与眼镜佩戴
    │   ├── deskBookBuilder.ts  # 3D 桌面真书倾角支架、共享精装书壳、1.5×超采样排版与 3D 柔性翻页动画
    │   ├── ReadingRoomEngine.ts# Three.js 场景主循环、过道寻路、碰撞检测与 4 视角摄像机
    │   └── roomBuilder.ts      # 阅览室桌椅、书架、绿罩台灯、水杯、桌面单本占位真书与座椅光圈建模
    └── storage/bookDb.ts       # 本地磁盘 Vault 优先 + IndexedDB 兜底的持久化层
```

---

## 数据边界说明

| 数据类别 | 存储位置 | 是否上传至在线服务器 |
| --- | --- | --- |
| 导入的书籍正文（`.txt` / `.md`） | 本地 `local-vault/books/` 或浏览器 IndexedDB | **绝不上传** |
| 书籍封面与多张壁纸原图 | 本地 `local-vault/books/*/wallpapers/` 或 IndexedDB | **绝不上传** |
| 读书笔记与摘录（支持导出 `.md`） | 本地 `local-vault/notes/` 或 IndexedDB | **绝不上传** |
| 阅读进度与累计阅读时长 | 本地 `local-vault/progress/` 或 IndexedDB | **绝不上传** |
| 3D 座位号、人物坐标/穿搭、书名标题、剩余计时 | 内存态实时广播 | 仅在开启「在线共读」时同步 |

## 资产离线再生成与许可说明
- 若需从原始 VRoid CC0 模型与 Quaternius 动画库重新打包 `public/anime-avatars/`（需 Python 3 与 `Pillow`）：
  ```bash
  python scripts/optimize-vroid.py
  python scripts/prune-animations.py
  ```
- 角色与动画的开源/公有领域来源署名见 [LICENSE_CC0.txt](public/anime-avatars/LICENSE_CC0.txt)。
- 长期研发与系统架构文档入口见 [docs/PROJECT.md](docs/PROJECT.md)、[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 与 [.context/module-index.md](.context/module-index.md)。
