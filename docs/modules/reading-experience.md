# 半沉浸与全沉浸阅读体验（reading-experience）

## 职责 (Responsibilities)
提供书本阅读核心交互与多模态阅读呈现：负责在半沉浸桌面视角中把本地书籍内容按行宽分页、渲染到 3D 立体弯曲双页 CanvasTexture 并驱动物理翻页动画，提供纸色/对比度/视野大小/快捷笔记/眼镜镜框叠层等控制；同时承担全沉浸大窗阅读器、书架管理弹窗、视角说明弹窗及入座/超时柔音提示。

## 对应目录 (Corresponding Directories)
- `src/scene/deskBookBuilder.ts`
- `src/components/`（半沉浸 HUD、全沉浸阅读弹窗、本地书架弹窗、视角指南弹窗）
- `src/audio/chime.ts`

## 核心文件 (Core Files)
- `src/scene/deskBookBuilder.ts`
- `src/components/DeskReadingHud.tsx`
- `src/components/BookReaderModal.tsx`
- `src/components/BookShelfModal.tsx`
- `src/components/CameraGuideModal.tsx`
- `src/audio/chime.ts`

## 对外功能 (Public Features)
- **桌面半沉浸 3D 实体书**：支持正文与壁纸画廊双页显示、自动按字号分跨页（Spreads）、点击左右书页或键盘翻页触发柔性弯曲 3D 翻页动画、三档纸张色调（防眩羊皮 / 柔和米纸 / 夜间深墨）、90%–130% 对比度调节，以及首图独立占框防重叠排版；书架托台支持 `15°–75°` 倾斜角度实时调节（默认 `60°`）。
- **一二级分组阅读菜单与阅读方案**：底部 `DeskReadingHud` 一级菜单仅保留翻页、二级菜单入口（`视角`、`排版`、`方案`、`笔记`）及核心操作（含 `一键沉浸`）；各二级弹窗按需在上方展开，互不叠压且预留后续排版扩展区；`方案` 支持将当前视角朝向（鼠标左键拖拽偏航/俯仰角 `deskLookYaw/Pitch`）、视角距离、书架倾角、书幅、字号、纸色、对比度与镜框保存为命名方案并支持一键应用、覆盖更新及设为默认启动方案。
- **沉浸阅读自动收起与对称圆环状态**：仅在读书状态（`desk` 阅读模式下）生效——进入阅读后 10 秒无底栏交互（或点击「一键沉浸」）自动隐藏顶中视角栏与底部菜单栏，并将左上角在线/人数与右上角倒计时对称收缩为 `78×78` 圆形进度/状态环；鼠标移回底部菜单原位静止停留满 2 秒不动后自动重新唤出菜单栏。
- **第一人称眼镜光学感与缩放**：随 `AvatarConfig.glasses` 渲染无遮挡视野边缘镜框；滚轮缩放视角远近并与书幅联动。
- **全沉浸大窗阅读**：完整壁纸全屏背景、可调字体大小与深色纸张、单节滚动进度记忆、读书笔记（含摘录与正文）列表及一键导出 `.md` 文档。
- **限时阅读柔音**：Web Audio API 合成的温和入座、15 秒临近提醒与超时收尾和弦提示音，支持全局静音。

## 关键数据结构 (Key Data Structures)
- `DeskBookContentState`：控制当前书目、章节与跨页序号、壁纸索引、`galleryMode`、`paperTone`（`'ivory' | 'parchment' | 'dark'`）、`contrastBoost` 与 `fontScale`。
- `DeskBookRig` & `PageFlipAnim`：包含双静态页面网格、正反独立镜像贴图的可变形 `turningGroup` 网格与翻转进度状态机。
- `BookRecord`、`ReadingProgress`、`ReadingNote`、`DeskReadingScheme`、`LocalProfile`（定义位于 `src/types/room.ts`）。

## 主要接口 (Main Interfaces)
- `createDeskBookRig`、`buildOpenBookShell`、`createDecorativeBookMaterials`、`setDeskBookTilt`、`getDeskBookCenterLocal`、`updateDeskBookContent`、`animateDeskBookRig`、`buildChapterSpreads`、`disposeDeskBookRig`（含 `DEFAULT_DESK_BOOK_TILT_DEG`、`DEFAULT_DESK_DISTANCE`、`DEFAULT_DESK_BOOK_SCALE`、`DEFAULT_DESK_CONTRAST_BOOST`，通过 `RepoMap MCP` 查询细节）。
- React 组件：`DeskReadingHud`（含一二级菜单切换及 `schemes` / `onSaveScheme` / `onApplyScheme` / `onUpdateScheme` / `onToggleDefaultScheme` / `onDeleteScheme` / `onResetDefaults` 等方案管理回调）、`GlassesViewportOverlay`、`BookReaderModal`、`BookShelfModal`、`CameraGuideModal`。

## 与其他模块的业务关系 (Business Relationships with Other Modules)
- 依赖 `local-storage` 读取书籍正文、壁纸图像及存取阅读进度和笔记；导入新书后触发 `App.tsx` 刷新本地书架状态。
- 通过 `App.tsx` 编排，与 `scene-camera` 保持 `desk-reading` 摄像机位置、书页射线拾取和离座状态同步；调整眼镜选项时同步回调 `avatar-vrm` 更新角色 3D 眼镜。

## 修改注意事项 (Notes on Modifications)
- **高光抗过曝与暗席清晰度约束**：阅览室含 IBL 与方向光混合照明，静态书页及翻转书页材质必须保持低 `envMapIntensity`（当前 `0.08`）、高 `roughness`（`0.96`）及暖调 `color` 抑制反射，同时配合 `emissiveMap` 低强度纸面自发光补光（亮纸 `0.20–0.29` / 深墨 `0.10–0.16`）与 `1.5×` Canvas 超采样，使背光席位文字同样保持高对比清晰度。
- **书脊无缝拼接约束**：`leftPageMesh` 与 `rightPageMesh` 须在中心线 `x = 0` 处贴合汇入书脊凹槽（`pageProfileY`），由 `stackGutter` 与 `headbandTop/Bottom` 承托中缝，避免出现中缝镂空。
- **翻页正反贴图镜像**：`flipBackGeom` 为贴合背面观察与中缝坐标，创建几何时已对 UV 横坐标做了 `1 - u` 反转并使用 `THREE.BackSide`；切勿再用 `rotation.x = Math.PI` 旋转背面，否则文字会上下倒置。
- **书架倾角联动防穿模约束**：`bookTiltPivot` 的 `position.y/z` 必须随倾角通过 `setDeskBookTilt` 与固定前托槽点联动计算，`standLip` 挂在 `bookTiltPivot` 下且 `standProp` 随角度动态拉伸，书签丝带长度需保持不探出托槽底部，避免大倾角（如 `60°–75°`）下书底或丝带穿入桌面。
- **多图文不重叠约束**：章节首页插图（`hasFrontispieceBanner`）渲染时，`buildChapterSpreads` 的行高预算（`firstPageOverhead`）与 `renderSinglePageCanvas` 的正文起始 `y` 值必须同步保持足够间距。

## 测试方式 (Testing Approach)
- 构建并运行 Node 脚本检验 `buildChapterSpreads` 中文字符换行与多跨页拆分数量，以及 `animateDeskBookRig` 翻页中段拱高、翻页起止状态清理。
- 运行 `npm run build` 验证所有 TSX 组件 props 与严格类型匹配。

## 当前已知问题 (Known Issues)
- 浏览器中翻页动态网格与 Canvas 重绘暂依赖人工肉眼验证；超长单章首次进入桌面模式时会在前端同步切分全章行数据，若导入数百万字整本小说建议在存储层预先分节（当前分章上限约 1400 字/节已有效规避该瓶颈）。
