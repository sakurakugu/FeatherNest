# 移动端「工具」模块（云端后台工具页移植）

对应 `apps/console/src/modules/工具`：工具首页、图片编辑/格式转换/图片拼接、文件中转站（房间直传）。

## 入口与 Props

- `apps/mobile/src/Tools.tsx`
  - `export function Tools(props?: ToolsProps)`，`ToolsProps = { initialPage?: 'home' | 'image' | 'transfer' }`。
  - 同时再导出 `ImageTools`、`FileTransfer`、`ImageToolTab`、`ImageToolsProps`、`FileTransferProps`。
  - 首页两个分组入口：图片处理 → 图片工具；文件传输 → 文件中转站。
- `apps/mobile/src/tools-admin/ImageTools.tsx`
  - `ImageTools(props?: { initialTab?: 'editor' | 'convert' | 'stitch' })`，页内标签切换三种工具。
- `apps/mobile/src/tools-admin/FileTransfer.tsx`
  - `FileTransfer(props?: FileTransferProps)`，
    `FileTransferProps = { signalAuth?: 'cookie-only' | 'bearer'; apiBase?: string; token?: string; initialRoom?: string }`。
  - 默认 `signalAuth='bearer'`，使用当前设备令牌连接文件直传 WebSocket。
    `apiBase`/`token` 缺省时从 `Access`（当前登录会话）读取。

## 功能覆盖

### 图片工具（纯 JS 本地处理，无 DOM / Canvas / 新增依赖）

- 图片编辑：系统选择器选图、EXIF 方向校正、可拖动/四角缩放裁剪框（自由、1:1、4:3、16:9、3:4、整张选中、适配当前比例）、左/右转 90°、水平/垂直翻转、亮度/对比度/饱和度/灰度/模糊、输出缩放 10%~200%、PNG/JPG 导出（质量、文件名）、缩放后输出尺寸、导出到 Android 目录（SAF）。
- 格式转换：每次选一张并支持继续添加、同图去重、列表/卡片视图、当前选中、移除、清空、PNG/JPG 目标格式与 JPG 质量、转换选中/全部（只选一次目录后逐个写入）、成功/失败计数。
- 图片拼接：横向、纵向、字幕拼接（首张完整、后续保留底部比例）、宫格（1~8 列、1:1/4:3/3:4/16:9、铺满裁切/完整留白）、目标尺寸/间距/画布边框、透明背景或纯色背景（预设+十六进制）、顺序上移/下移/移除、预览大图（点击预览）、PNG/JPG 导出。
- 所有页面均有中文 loading / error / empty / busy 状态；错误就地 `Notice` 展示或 Alert。

### 文件中转站

- 房间：4~32 位房间码校验、刷新房间码、复制房间码、设备名称（AsyncStorage 记忆）、断开/重连、连接状态。
- 设备：`joined` / `peer-joined` / `peer-left` 设备列表与连接状态，选中目标设备。
- 待发送文件：`NestPhone.pick('file')` 选择，读取字节（XHR + fetch 兜底），显示大小/MIME/移除/清空。
- 协议层 `transfer-engine.ts`：与云端页面一致的 WebSocket 信令（offer/answer/ice-candidate）、STUN、`RTCDataChannel('file-transfer')`、16KB 分片、2MB bufferedAmount 背压、`file-meta`/`file-complete`、进度、错误记录；接收端缓存字节并可保存。
- 传输记录：方向、对方、文件名、字节进度、状态（等待/发送中/接收中/完成/失败）、清空记录。
- **已连通条件**：应用入口调用 `registerGlobals()`（`react-native-webrtc`）并把 `RTCPeerConnection` 等标准全局对象暴露给协议层；后端 `_校验WebSocket登录态` 允许 `Authorization: Bearer` 的 full_client 设备令牌（吊销/过期由设备会话校验处理）。不支持的平台（如 Expo Go）会在“能力诊断”中逐条说明原因并禁用连接。
  - 证书/权限：只使用 WebRTC DataChannel，不请求相机或麦克风。
  - 依赖：`react-native-webrtc@155.0.2` 已加入 `apps/mobile/package.json`，需重新构建 Android 开发包或正式包。

## 支持格式与限制

- 输入：JPG（含 EXIF 方向 1~8）、PNG（非隔行；8/16 位灰度/RGB/RGBA、调色板、灰度+alpha 的常规色型）。
- 输出：PNG、JPG（JPG 会把透明区域填白，与云端转换一致）。
- 不支持：WebP、AVIF、GIF、BMP 解码与 WebP/AVIF 导出（界面会提示并保持选择 PNG/JPG）。不保留 EXIF、ICC。
- 上限：单张解码上限 2400 万像素；拼接结果 6400 万像素；编辑导出 4000 万像素。大图可能较慢或内存不足，建议先缩小。
- 模糊用盒式模糊近似 CSS filter blur（便于纯 JS 实现），颜色参数与 CSS 滤镜常用系数一致。
- 图片编辑的变换顺序按云端 Canvas 语义：先旋转，再按画布方向翻转/调色，再裁剪；导出与预览一致。
- 系统选择器为原生 `NestPhone.pick`（单选），多张需重复点击添加。导出通过 Android SAF 选择目录（一次选目录、逐文件写入）；未授权/取消不写文件。
- 依赖说明：`react-native-webrtc` 用于房间直传；`jpeg-js@0.4.4`、`pako@2.1.0` 从 npm 安装；`buffer@6.0.3` 为 Hermes 补上上游 jpeg-js 编码器需要的 `Buffer`，解码使用 `useTArray: true` 直接返回 `Uint8Array`。原来的 `vendor` 源码副本与许可证文件已删除。PNG 容器/CRC 由 `imageCodec.ts` 自实现。`imageIO.ts` 以相对路径引用 expo@58 嵌套携带的 `expo-file-system@58.0.18`（legacy SAF/写文件、cacheDirectory），若 Expo 升级导致路径变化需同步调整或改用依赖做正式导入。

## 主要文件

- `apps/mobile/src/Tools.tsx` — 工具首页与内部页切换，重导出
- `tools-admin/ImageTools.tsx` — 图片工具三标签
- `tools-admin/ImageEditor.tsx` / `ImageConverter.tsx` / `ImageStitcher.tsx` — 三个工作台
- `tools-admin/CropOverlay.tsx` — 触控裁剪蒙层
- `tools-admin/controls.tsx` — 卡片、按钮、滑块（自实现 PanResponder，不依赖 slider 库）、进度条、提示
- `tools-admin/imageCodec.ts` — PNG 容器 + JPEG 编解码、EXIF 方向、base64
- `tools-admin/imageOps.ts` — 裁剪/旋转/翻转/缩放/调色/拼接布局与渲染
- `tools-admin/imageIO.ts` — NestPhone 选择、XHR 字节读取、SAF 保存
- `tools-admin/transfer-core.ts` — 房间/消息/进度/字节纯逻辑
- `tools-admin/transfer-engine.ts` — WebSocket 信令 + RTCPeerConnection/DataChannel 协议层
- npm 依赖：`jpeg-js@0.4.4`、`pako@2.1.0`、`buffer@6.0.3`（以及 `@types/pako`）

## 验证

- 在 `apps/mobile` 运行 `npm run typecheck` 通过。
- 在 `apps/mobile` 运行 `npm test`：50 项全部通过。
- 另用 Node 临时脚本验证：PNG RGBA 逐字节往返一致、JPEG 编码再解码、EXIF Orientation=6 旋转、多色型 PNG（RGB/RGBA/灰度/灰度+alpha/调色板+透明/16 位灰度）、裁剪/旋转/翻转/缩放/调色、四种拼接布局与透明留白、transfer-core 的房间校验、WS 地址、消息解析、字节归一化和进度。
- `npx expo export --platform android` 通过（全站搜索的跨项目引用问题已修复）；`gradlew assembleDebug` 构建并安装成功，真机能力诊断显示 WebRTC DataChannel 和 Bearer 设备令牌鉴权均通过；用 aiortc 对端验证了 offer/answer 与 `file-transfer` DataChannel 打开。
