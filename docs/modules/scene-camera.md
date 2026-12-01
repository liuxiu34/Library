# 3D 阅览室场景与视角控制（scene-camera）

## 职责 (Responsibilities)
构建 3D 阅览室建筑空间与物理光影氛围，维护 12 个座位状态、桌椅书架物理碰撞检测、过道最短路径自动寻路、AI 伴读读者轮换生命周期，以及四套摄影机视角（`overview`、`third-person`、`first-person`、`desk-reading`）的防穿帮平滑控制与点击拾取射线派发。

## 对应目录 (Corresponding Directories)
- `src/scene/`（引擎核心循环、房间建模、程序化木纹/布艺纹理）
- `src/data/presets.ts`（座位坐标系、障碍碰撞箱、AI 读者模板）
- `src/types/room.ts`（场景与视角类型定义）

## 核心文件 (Core Files)
- `src/scene/ReadingRoomEngine.ts`
- `src/scene/roomBuilder.ts`
- `src/scene/textures.ts`
- `src/data/presets.ts`

## 对外功能 (Public Features)
- 全景俯瞰空座高亮、第三人称防遮挡弹簧臂跟拍、默认免锁鼠第一人称（可选按 `F` 锁鼠）、半沉浸桌面阅读环顾视角切换。
- 点击任意绿圈空座自动规划过道避障航点步行过去并入座；靠近座位按 `E` 快速落座/离座。
- 点击馆内其他读者弹出其当前读物与剩余自习时间，并在 12 席桌位台灯之间联动占用亮灯与桌面唯一真实精装占位书（`deskBookGroup`）状态；顶部人称切换栏采用三列网格布局并在最大化窗口保持水平居中。

## 关键数据结构 (Key Data Structures)
- `CameraMode`：`'overview' | 'third-person' | 'first-person' | 'desk-reading'`
- `SeatLayout` / `SeatRuntimeState`：描述座位坐标 `x/z`、面向角 `chairYaw`、桌面偏移 `deskX/deskZ`、台灯位置、过道入口点 `approachX/approachZ` 及当前占用信息。
- `BoxCollider` & `ROOM_COLLIDERS`：桌子与书架轴对齐碰撞包围盒（含左右两翼双排书架 4 条独立碰撞箱与 `LIBRARY_BAY_LAYOUTS` 16 组按国家/语区编目的架位配置），供滑动碰撞解析与第三人称相机防遮挡射线共享。
- `HudSnapshot`：节流推送给 React HUD 的房间视角、邻近空位、当前半沉浸距离/偏航角及座位列表快照。

## 主要接口 (Main Interfaces)
- `ReadingRoomEngine`：提供 `notifySplashReady`、`beginSplashReveal`、`setCameraMode`、`setDeskReadingActive`、`walkToAndSit`、`walkToBay`、`highlightBay`、`updateShelfCatalog`、`resetShelfZoom`、`sitImmediately`、`standUp`、`updateSelfProfile`、`updateSelfReadingState`、`upsertRemotePeer`、`updateDeskBook`、`setDeskDistance`、`setDeskBookScale`、`setDeskBookTilt`、`setDeskLook`、`resetDeskLook`、`dispose` 等控制方法与 `onShelfBookClick` 回调（精确行号与调用方请用 `RepoMap MCP` 查询 `ReadingRoomEngine`）；检测到读者位于书架前方区域（`nearBookshelf`）时，第一/三人称滚轮可拉近至贴肩并解锁最高 `2.8×` FOV 特写放大以清晰查看书脊与架签；悬停或点击 3D 书架上的实名书本时实时透出 `hoveredShelfBook` 书名提示并弹出详情/阅读卡片。构造函数支持 `options.startPausedForSplash`，等待开屏 Worker 首帧就绪握手（`splashReadyPromise`，`750ms` 兜底超时）后再启动 `preloadAvatarAssets`，在 `PMREM` 与房间建模之前提前排入 6 位读者加载任务，随后逐材质+网格类型去重分帧执行增量 `compileAsync` 预编译着色器，并仅在首个角色就位与场景就绪后各执行一次 `16×16` 裁剪的预热渲染；在 `beginSplashReveal()` 时先同步绘制首帧全屏画面再触发入馆推镜（`1.35s`）衔接，避免退场露白。
- `buildReadingRoom` & `updateSeatVisual`：生成场景实体（含南侧闭合双开木质镶玻璃大门与侧窗门楣体系、全馆护墙板/壁柱/窗台/吊顶纵梁线脚与壁灯/挂画/挂钟装饰、北侧窗外风格化动漫海景全景画板、GPU UV 飘动云层与自定义 GLSL 海面波光浪纹动态叠加层、`RoomVisuals.updateBackdrop` 每帧驱动接口、16 座带浮雕槽柱/四边铜框与珠板背板的倒角实木书架、单 draw-call `2048×2048` 书架搁板中图法索书号铭牌图集、单 draw-call `2048×2048` 实名书脊书名图集 `createBookSpineTitleAtlas` 与 3D 借出徽标/点击拾取盒 `shelfBookHitMeshes` + `updateShelfCatalog` 动态更新接口、弧背精装多色参差变化实例化书本与原文件字节数驱动厚度公式、分层镶板接待台、接待台 3D 数字书目检索终端点击拾取、`setHighlightedBay` 地面导引光环、曲面叶片绿植以及基于 `InstancedMesh` 批处理的 12 席座椅、缝线皮垫、笔托、空心瓷杯与封口台灯底座）与动态切换单个座椅灯光及占座光环外观；支持传入 `maxAnisotropy` 提升大角度斜看贴图清晰度。

## 与其他模块的业务关系 (Business Relationships with Other Modules)
- 调用 `avatar-vrm` 创建、换装并逐帧驱动主角、AI 伴读及远端书友的 3D 人物实例。
- 在 `desk-reading` 状态下接管 `reading-experience` 的 3D 实体书摆放与点击翻页射线响应。
- 将本机角色轻量状态通过 `App.tsx` 导出给 `presence-sync`，并消化远端推送的房间成员坐标。

## 修改注意事项 (Notes on Modifications)
- **桌面书本朝向补偿**：`deskBookRig.root.rotation.y` 必须为 `activeSeat.chairYaw + Math.PI`，确保左页在读者左手边且页首朝上，不可改为直赋 `chairYaw`。
- **半沉浸构图与底栏避让约束**：`desk-reading` 默认 `deskDistance` 设为 `0.72`，并通过 `getDeskBookCenterLocal(deskBookTiltDeg)` 动态追踪不同倾角下的书心世界坐标，配合随倾角微调的 `restElevation` 与向下构图偏置（`framePitchBias = 0.082`），确保默认入座阅读时 3D 书本与托台稳定位于页面上方安全区、不与底部 `DeskReadingHud` 重叠。
- **翻页快捷键与移动解耦**：处于 `desk-reading` 模式时，方向键 `ArrowLeft`/`ArrowRight` 绑定为翻页信号，禁止在 `updateSelfMovement` 中响应方向键导致读者误触起身离座。
- **相机隐藏人物规则**：`first-person` 与 `desk-reading` 下须保持隐藏 `selfRig.root` 以免头模/眼镜片穿进镜头遮挡书本，同时仍照常向 `presence-sync` 输出坐姿状态。
- **俯瞰视角室内防横梁遮挡约束**：屋顶木质横梁底面位于 `y = 5.12`，`overview` 视角（默认 `fov = 60`、`overviewPitch = 0.33`、`overviewDist = 11.2`）在 `computeDesiredCamera` 中通过射线安全包围盒（`y <= 4.72`、`x ∈ [-13.4, 13.4]`、`z ∈ [-8.2, 8.6]`）限制在横梁之下与扩展后左右双排书架内墙以内，禁止将默认俯瞰高度或缩放上限抬升至天花板横梁上方，以免横梁横穿遮挡座位标签。
- 新增或移动桌椅位置时，务必同步更新 `presets.ts` 中的 `ROOM_COLLIDERS`、`SEAT_LAYOUTS` 及其过道 `approachX/Z`，避免寻路卡死或穿桌。

## 测试方式 (Testing Approach)
- 执行 `npm run build` 检查 Strict TypeScript 与 Three.js 类型兼容性。
- 通过 Node 脚本构造 `PerspectiveCamera` 在 `chairYaw = 0` 与 `chairYaw = Math.PI` 下校验桌椅偏移与桌面书页 NDC 投影方位。
- 在浏览器实际验证 `1/2/3/Tab/F/E` 视角切换、点击最远角座位寻路与桌边擦碰滑动。

## 当前已知问题 (Known Issues)
- 缺乏带 headless WebGL 上下文的自动截屏测试，阴影、抗锯齿与弹簧臂贴墙视感需在浏览器运行态下手工确认。
