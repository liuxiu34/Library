# 本地书库与数据持久化（local-storage）

## 职责 (Responsibilities)
实现 **Local-First（本地优先）** 统一持久化门面，自动探测当前是否挂接本地磁盘服务（`./local-vault/`），在桌面客户端/本地服务模式下通过 REST 接口直接把大体积书籍与壁纸写入本地硬盘，在纯在线无后端写入环境下无缝降级为浏览器 `IndexedDB`，确保个人阅读资产 100% 保留于用户端。

## 对应目录 (Corresponding Directories)
- `src/storage/`（前端存储适配与文本/图片预处理工具）
- `src/data/sampleBooks.ts`（内置高质量示例书籍与壁纸初始化生成器）
- `server/local-vault.mjs`（Node 本地硬盘 REST 处理器）

## 核心文件 (Core Files)
- `src/storage/bookDb.ts`
- `src/data/sampleBooks.ts`
- `server/local-vault.mjs`

## 对外功能 (Public Features)
- 启动时探测 `/api/vault/ping` 自动识别存储后端（`local-disk` 或 `browser-indexeddb`）并缓存探测结果；首次打开自动填充精美预置示例书籍。
- 电子书导入流水线：支持自动识别 UTF-8 与 GB18030 中文编码，按中文章节标题或字数段落自动分页分节；支持批量壁纸导入与可选客户端 Canvas WebP 压缩（限制最大边 `1600px`，同时输出原体积对比统计）。
- 读书笔记、阅读进度（章节/壁纸/滚动比例/累计秒数）与个人角色及桌面阅读方案预设（`profile.json`，含 `deskSchemes` / `defaultSchemeId`）增删改查及本地空间占用估算。

## 关键数据结构 (Key Data Structures)
- `BookRecord`、`BookChapter`、`BookWallpaper`、`ReadingProgress`、`ReadingNote`、`StorageStats`、`DeskReadingScheme`、`LocalProfile`（位于 `src/types/room.ts`）。
- 磁盘 Vault 目录树结构：`./local-vault/{books/<id>/meta.json, books/<id>/wallpapers/<wpId>.<ext>, progress/<bookId>.json, notes/<bookId>.json, profile.json}`（其中 `profile.json` 按 `LocalProfile` 存储昵称、形象以及可选的 `deskSchemes` / `defaultSchemeId`）。

## 主要接口 (Main Interfaces)
- 前端接口：`detectLocalVault`、`listAllBooks`、`saveBook`、`deleteBook`、`listAllReadingProgress`、`saveReadingProgress`、`listNotesForBook`、`saveNotesForBook`、`loadLocalProfile`、`saveLocalProfile`、`getStorageStats`、`decodeSmartText`、`splitTextIntoChapters`、`processWallpaperFile`。
- 服务端 REST 路由（`/api/vault/*`）：`GET /ping`、`GET|PUT /profile`、`GET|POST /books`、`DELETE /books/:bookId`、`GET|PUT /books/:bookId/wallpapers/:wpId`、`GET /progress`、`PUT /progress/:bookId`、`GET|PUT /notes/:bookId`（精准路径匹配逻辑用 `RepoMap MCP` 查阅 `handleVaultRequest`）。

## 与其他模块的业务关系 (Business Relationships with Other Modules)
- 为 `reading-experience` 提供书架数据、章节文本、壁纸访问路径及进度/笔记落盘支持。
- 由 `desktop-runtime` 的服务启动逻辑决定挂载 `handleVaultRequest` 或彻底屏蔽（纯中继模式强制返回 404）。

## 修改注意事项 (Notes on Modifications)
- **路径与安全边界**：`local-vault.mjs` 中所有由客户端传入的 `bookId` 与 `wpId` 必须经过 `safeId()` 正则白名单过滤，禁止直接拼接外部路径导致目录穿越；JSON 载荷上限 20 MB，单张二进制壁纸上限 64 MB。
- **双端行为对等**：任何针对 `BookRecord` 或 `ReadingProgress` 字段的新增，都必须同时保证磁盘 `meta.json`/端点读写与 IndexedDB schema 升级兼容，不能假设总有 `/api/vault`。
- **绝不上传原则**：本模块中除向本机 `127.0.0.1` 的 `/api/vault/*` 读写外，严禁向任何外部在线域名或 WebSocket 发送数据。

## 测试方式 (Testing Approach)
- 自动化 Node 集成测试验证 `local-vault.mjs` 的 REST CRUD、壁纸二进制上传与读取及级联删除；验证 `ONLINE_RELAY_ONLY=1` 时 `/api/vault/*` 严格返回 404 不写入任何文件。
- 运行 `npm run build` 检查浏览器 IndexedDB 事务封装和 `File` 处理的类型严格性。

## 当前已知问题 (Known Issues)
- IndexedDB 存储大批量未压缩原图壁纸时受宿主浏览器单域磁盘配额限制；桌面客户端版无此配额瓶颈。
- `local-vault/.desktop-window` 与书库共处 `local-vault/` 根目录，若未来做用户级书库迁移备份功能需注意排除 `.desktop-window` 浏览器运行目录。
