# 动漫 VRM 人物与骨骼动画（avatar-vrm）

## 职责 (Responsibilities)
管理固定男女比例的动漫风格 VRM 模型资产、离线去裙改裤与体积减负管线、多外观部件（发色/肤色/瞳色/表情/眼镜/服装/跨发型供体）实时渲染定制、优先级排队异步解析加载，以及基于 Quaternius CC0 人型动作库的跨骨架四元数增量重定向与动作状态混合。

## 对应目录 (Corresponding Directories)
- `src/avatar/`（VRM 骨骼动作重定向器）
- `src/scene/avatarBuilder.ts`（人物生命周期、着色、供体换发、队列调度与 mixer 控制）
- `public/anime-avatars/`（离线处理后的 `.vrm`、`reading-animations.glb` 与 CC0 许可声明）
- `scripts/`（`optimize-vroid.py`、`prune-animations.py`）

## 核心文件 (Core Files)
- `src/scene/avatarBuilder.ts`
- `src/avatar/vrmAnimation.ts`
- `scripts/optimize-vroid.py`
- `scripts/prune-animations.py`

## 对外功能 (Public Features)
- 固定男性（`1.74m`）与女性（`1.62m`）标准身高，支持发型（含长直发跨供体 `female_longhair`）、五官神态（5 种表情预设 + 随机自然眨眼）、发色/肤色/瞳色、服装款式与色系、3D 眼镜配饰定制。
- 全部 4 套女生外观均已改造成长裤拓扑（含校服西裤/休闲裤/运动卫衣裤）。
- 行走、站立呼吸、落座看书（含微低头与右手规律翻页偏移）均通过真实骨骼动画与自然手指弯曲姿态呈现，告别机械手臂。

## 关键数据结构 (Key Data Structures)
- `AvatarConfig`：包含 `gender`、`hairStyle`（`HairStyleId`）、`outfitStyle`（`OutfitStyleId`）、`hairColor`、`skinTone`、`eyeColor`、`faceStyle`、`glasses`、`outfitColor`、`accentColor`。
- `AvatarAnimState`：`'idle' | 'walk' | 'sit'` 三态动作机，驱动 `THREE.AnimationMixer` 执行 `crossFadeFrom`。
- `AvatarRig`：封装 Three.js 节点、`VRM` 实例、`mixer`、`actions`、`sitOffset`（落座大腿高度与椅面纵深校准向量）、供体发型 `hairVrm` 与悬浮名牌。

## 主要接口 (Main Interfaces)
- `createAvatarRig`（支持可选 `showNameplate` 与 `onBeforeReveal` 异步着色器预热钩子）、`preloadAvatarAssets`、`applyAvatarCustomization`、`animateAvatarRig`、`updateAvatarNameplate`、`disposeAvatarRig`、`subscribeAvatarLoading`（精确定义与调用位置通过 `RepoMap MCP` 查询）。
- `retargetHumanoidAnimationClips`：读取参考姿态 `A_TPose`，按父子骨骼链计算世界空间四元数增量并映射至目标 VRM 的标准化骨骼。

## 与其他模块的业务关系 (Business Relationships with Other Modules)
- 被 `scene-camera`（阅览室主角/AI/远端成员）与 `AvatarCustomizerModal.tsx`（3D 换装预览窗）调用。
- 向 `App.tsx` 与 `LibrarySplashOverlay.tsx` 暴露 `subscribeAvatarLoading` 加载队列计数与错误状态（`{ pending, total, failed, lastError }`，通过 `enqueueParseTask` 将 VRM 解析、骨骼合并、动画重定向与供体换发等 CPU 阶段按优先级串行化并在任务间用 `setTimeout(0)` 让出主线程事件循环；`onBeforeReveal` 在 `enqueueParseTask` 之外并行等待 `sceneReadyPromise` 后编译着色器，且整体资产预加载在 `notifySplashReady()` 握手后启动以兼容 React StrictMode 挂载清理并避免抢占 HTTP 连接；若 `.vrm`/`.glb` 静态资产缺失返回 404，会关闭 `loadingRing` 并通过 `failed` 计数向 HUD 提示具体错误），配合运行在 `OffscreenCanvas` 独立 Web Worker 与 WAAPI 合成线程中的 5.6 秒「飞书化翼」开屏动画，隔离后台 VRM 解析对开屏流畅度的影响。

## 修改注意事项 (Notes on Modifications)
- **同材质图元合并与重打包**：`optimize-vroid.py`（含 `merge_same_material_primitives` 及 `--merge-existing` 原地合并入口）会将同一网格下无 morph target 且同材质/属性布局的零散图元（如上百个独立发丝图元）合并为单个图元；若重新导出 VRM 资产须保持该合并步骤以避免运行时绘制调用激增。
- **未就绪名牌隔离**：`animateAvatarRig` 严格要求 `vrm` 且 `modelHolder.visible` 为真才展示悬浮名牌，确保提前跳过开屏或慢加载时不会出现空座孤立名牌。
- **禁止还原裙装与放开体型修改**：`optimize-vroid.py` 针对 `Sendagaya_*` 与 `Vita`/`Victoria_Rubin` 拆分了独立 `Pants_01_CLOTH` 材质，调整肤色时不得影响裤装区域；`OUTFIT_STYLE_OPTIONS` 仅保留裤装女性款式。
- **Morph 裁剪一致性**：`optimize-vroid.py` 仅保留 `neutral`、`blink`、`fun`、`joy` 四组表情并重映射 `blendShapeGroups` 索引；若日后新增面部表情（如 `angry`），须同步调整脚本的 `KEEP_BLENDSHAPE_PRESETS` 并重新生成模型。
- **VRM 0.x 坐标约定**：VRoid 导出的 VRM 0.x 模型朝向 `-Z`，主体需 `VRMUtils.rotateVRM0(vrm)` 转为 `+Z`，而挂载于基础模型 `head` 骨骼下的 `donorVrm` 严禁再调用 `rotateVRM0` 否则发型将前后颠倒。
- **坐姿高度自动测量**：新增或修改动作库时不得删去 `A_TPose` 帧及 `root` 稳定四元数轨道；若 `Sitting_Idle_Loop` 首帧坐姿改变，`loadAnimeVrmForRig` 会自动重测 `leftUpperLeg` 世界坐标，无需硬编码写死高度偏移。
- **桌面单书唯一性约束**：入座阅读书本统一摆放于桌面（非交互视角下由 `roomBuilder` 渲染桌面 `deskBookGroup`，进入 `desk-reading` 时切换为 `deskBookRig`），禁止在 `AvatarRig` 胸前挂接悬浮书本，以免一/三人称切换或观察他人时出现一桌双书。

## 测试方式 (Testing Approach)
- 在 Node 中加载编译后的 `retargetHumanoidAnimationClips` 与真实 `dist/anime-avatars/*.vrm` + `reading-animations.glb`，校验 6 套可选模型重定向无异常、`happy/relaxed/blink` 表情齐全、摆臂与指骨弯曲度正常。
- 通过 Python 检查所有输出女生 `.vrm` 均无 `Bottoms` 裙装图元且存在合法 `Pants` 图元。

## 当前已知问题 (Known Issues)
- 跨模型互换发型的供体挂载依赖 `head` 骨骼相对原点接近，尚未对不同模型头围做额外比例微调。
- 新增 `avatar-vrm` 资源依赖 Python + `Pillow` 离线脚本执行重新打包，尚未集成进 `npm run build` 自动脚本链路。
