# 模块快速路由索引（.context/module-index.md）

> 用于在接收开发任务后，快速定位目标特性所属的逻辑模块、对应目录及模块文档，然后通过 `RepoMap MCP`（`search`、`context`、`trace`、`impact`）精确定位相关代码行。禁止在此文件记录函数级调用链。

3D 阅览室房间建模、窗外风格化 3D 动漫海景贴图、桌椅台灯、座位状态光圈、过道寻路、碰撞检测、四视角相机切换（含室内横梁下俯瞰防遮挡）与插值
→ scene-camera
→ src/scene/ (ReadingRoomEngine.ts, roomBuilder.ts, textures.ts), src/data/presets.ts, src/types/room.ts
→ docs/modules/scene-camera.md

动漫 VRM 人物模型、男女固定身高、发型/脸部/服装/眼镜定制、女生全裤装资产、骨骼动画重定向、走路/闲置/坐姿状态机、优先级加载队列与并发缓冲预取、5.6 秒群书化翼开屏动画
→ avatar-vrm
→ src/scene/avatarBuilder.ts, src/avatar/, src/components/LibrarySplashOverlay.tsx, public/anime-avatars/, scripts/ (optimize-vroid.py, prune-animations.py)
→ docs/modules/avatar-vrm.md

半沉浸桌面 3D 真书、可调倾角书架与无缝中缝、1.5×超采样双页排版、3D 柔性翻页动画、一二级阅读菜单与方案复用、10秒沉浸收起与对称圆环、全沉浸大窗阅读、读书笔记 CRUD 与导出、计时提示音
→ reading-experience
→ src/scene/deskBookBuilder.ts, src/components/ (DeskReadingHud.tsx, BookReaderModal.tsx, BookShelfModal.tsx, CameraGuideModal.tsx), src/audio/chime.ts
→ docs/modules/reading-experience.md

Local-First 双层存储、本地硬盘 ./local-vault/ REST 接口、浏览器 IndexedDB 回退、TXT/MD 编码识别与分章、壁纸原图/WebP 压缩、示例书目初始化
→ local-storage
→ src/storage/bookDb.ts, src/data/sampleBooks.ts, server/local-vault.mjs
→ docs/modules/local-storage.md

在线共读 WebSocket 广播、BroadcastChannel 多标签页同步、离线/在线双模切换、0 上传隐私数据边界校验、座位与在读书友抽屉
→ presence-sync
→ src/network/roomSync.ts, server/ws-server.mjs, src/components/ (DataBoundaryModal.tsx, SeatDirectoryDrawer.tsx)
→ docs/modules/presence-sync.md

桌面客户端独立窗口拉起、Gzip 内存缓存静态分发、开发并发启动、线上纯中继隔离运行（ONLINE_RELAY_ONLY）、Cloudflare Workers Static Assets 预览部署
→ desktop-runtime
→ server/prod-server.mjs, scripts/ (client.mjs, dev.mjs, cf-prepare.mjs), 启动本地客户端.cmd, vite.config.ts
→ docs/modules/desktop-runtime.md
