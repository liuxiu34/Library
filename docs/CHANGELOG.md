# 变更日志（CHANGELOG.md）

> 仅记录具有版本或系统里程碑意义的重要特性与架构演进。

---

## [0.2.1] - 2026-11-29

### 开屏飞书动画、俯瞰视角优化、窗外动漫海景与 Cloudflare 预览部署
- **「群书化翼飞舞」5.6 秒开屏动画与模型缓冲预加载**：新增 [LibrarySplashOverlay.tsx](file:///d:/BaiduNetdiskDownload/heima-ziliao/agent/Library/src/components/LibrarySplashOverlay.tsx)，以轻量 2D Canvas 3D 透视投影呈现书本启卷成翼、群书如鸟振翅飞向光海的三幕开屏动画（最短 `5.6s`，慢网最多缓冲至 `7.8s`，支持 `1.2s` 后跳过）；同步调整 [avatarBuilder.ts](file:///d:/BaiduNetdiskDownload/heima-ziliao/agent/Library/src/scene/avatarBuilder.ts) 提前并发预取 VRM 与动画缓冲并将队列计数延至模型/供体发型全部挂载后释放，同时在 [App.tsx](file:///d:/BaiduNetdiskDownload/heima-ziliao/agent/Library/src/App.tsx) 延后操作引导提示倒计时至开屏结束后触发。
- **俯瞰找座室内防横梁遮挡调整**：调低 [ReadingRoomEngine.ts](file:///d:/BaiduNetdiskDownload/heima-ziliao/agent/Library/src/scene/ReadingRoomEngine.ts) `overview` 默认参数至 `overviewPitch = 0.33`、`overviewDist = 11.2`、`fov = 60`（默认机位 `(0, 4.18, 8.59)`），并加入室内安全包围盒射线裁剪（`y <= 4.72`、`x ∈ [-9.3, 9.3]`、`z ∈ [-8.2, 8.6]`），防止相机穿出墙体或升至屋顶横梁（底面 `y = 5.12`）上方挡住座位视野。
- **北侧落地窗外风格化 3D 动漫海景全景贴图**：移除 `roomBuilder.ts` 原有室外绿色多面体树冠建模，在 [textures.ts](file:///d:/BaiduNetdiskDownload/heima-ziliao/agent/Library/src/scene/textures.ts) 新增 `createWindowSeascapeTexture` 生成 `2560×854` 风格化动漫晴空海景（立体卷云与积云、灯塔海角与浪花、白帆船、海鸥与星芒海面反光），配合各向异性过滤与无雾化材质，与室内 3D 美术风格保持一致。
- **Cloudflare Workers Static Assets 无侵入前端预览部署**：新增 [cf-prepare.mjs](file:///d:/BaiduNetdiskDownload/heima-ziliao/agent/Library/scripts/cf-prepare.mjs) 与 `cf:prepare` / `cf:deploy` 脚本，不改动 `vite.config.ts` 与本地桌面端链路即可打包推送至 Cloudflare Workers（当前线上预览 `https://reading-room.gutierrezeric9736.workers.dev`）。

---

## [0.2.0] - 2026-11-27

### 动漫 VRM 形象重构、骨骼动画重定向与性能优化
- **VRM 人物体系替换**：用 CC0 VRoid Beta 衍生动漫模型替换初代粗糙几何拼装人物，锁定男女基准身形（`1.74m` / `1.62m`），保留仅可定制头发、五官面容与服装配色的规则；全系列女生模型完成去裙装改造并重拓扑为长裤造型，另保留剥离躯干的纯长直发供体模型。
- **业界标准骨骼动画重定向**：从 Quaternius CC0 通用动作库裁剪出精简动画包 `reading-animations.glb`，编写跨模型四元数增量重定向器（`vrmAnimation.ts`），驱动肩部、手腕及全部 30 根指骨的自然摆动与呼吸曲度，替代早期僵硬正弦波代码插值，并动态校准坐姿大腿高度与椅面纵深。
- **加载速度倍增改造**：离线裁剪 36+ 个未使用嘴型 morph targets 与大尺寸内置缩略图并执行二进制 GC 与 WebP 贴图重压，单模型体积降至 `1.40–2.45 MB`；生产静态服务增加 Gzip 内存缓存（传输降至 `~650–930 KB`）；前端加入主角优先的错峰异步解析队列。

### 半沉浸桌面真书视角、一二级菜单与桌面单书重构
- **新增「半沉浸桌面读书视角」**：入座后点击「开始读书」默认滑入橡木桌面实体书阅读视角，保留环境光影、台灯氛围与同馆读者，支持拖拽鼠标左右环顾四周书友、滚轮联动距离与书幅、快速记笔记、三档纸色（防眩羊皮 / 柔和米纸 / 夜间深墨）、90%–130% 对比度调节，及与人物 3D 眼镜同步的第一人称镜框叠层；提供独立按键一键切换「全沉浸大窗」。
- **书架倾角调节、防遮挡构图与装订质感升级**：新增 `15°–75°` 书架倾角调节（默认 `60°`）并联动托槽与背后支撑杆防穿模；调优默认距离（`0.72`）与向下构图偏置使书本始终位于底部菜单上方；将书页重构为无缝中缝凹槽、纸叠、书头布与去除内框线的一体化真书，并升级 `1.5×` 超采样（`1536×2040`）、清晰无衬线排版字体、中文避头标点换行与 `emissiveMap` 背光补光。
- **一二级菜单、阅读方案与沉浸自动收起交互**：将底部阅读栏改造为「一级精简底栏 + 按需展开『视角 / 排版 / 方案 / 笔记』二级面板」，支持将拖拽视角朝向（`deskLookYaw/Pitch`）、远近、倾角、书幅与排版参数保存为命名方案并一键应用、覆盖更新或设为默认启动；新增读书状态 10 秒无操作自动收起（与「一键沉浸」按钮效果一致）、鼠标底部原位静止停留 2 秒唤出、左上角在线/人数与右上角倒计时对称圆环组件、4.5 秒自动消失的顶部提示条，以及三列网格顶部人称栏真居中修复。
- **桌面单书唯一性修复**：移除人物胸前悬浮书 `heldBook`，统一所有占座桌面复用 `buildOpenBookShell` 真实精装书壳与印刷纹理，消除第一/三人称及他人视角下出现一桌双书与书页穿帮的问题。

---

## [0.1.0] - 2026-11-26

### 原型初版与 Local-First 本地优先架构落地
- 搭建 Three.js 3D 在线阅览室原型（12 座位布局、木纹与 IBL 环境光、绿色台灯、空座寻路、限时自习计时与 AI 共读伴侣）。
- 落地「本地内核 × 在线表象」双层存储：增加本地磁盘书库 REST 服务（`./local-vault/`）、浏览器 `IndexedDB` 自动回退、UTF-8/GB18030 TXT/MD 章节解析、WebP 多壁纸压缩导入与笔记导出。
- 提供三套基础优化视角（全景选座、第三人称防穿墙、免锁鼠优先的第一人称），以及基于 `Edge/Chrome --app` 的 Windows 本地桌面客户端启动入口与零个人数据留存的 WebSocket 在线中继模式。
