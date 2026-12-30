# 栖羽移动端

React Native + Expo，优先验证 Android 的状态栏、键盘、返回手势和触摸交互。Release 包名为 `com.sakurakugu.feathernest`，Debug 包名为 `com.sakurakugu.feathernest.dev`。

## 开发

在仓库根目录执行 `python tools/1.启动项目.py --phone`（旧别名 `--mobile` 仍可用）。首次启动会独立安装依赖，通过 Expo 生成 Android 工程并运行。需要 Node.js 24、Android SDK、JDK 17~25（默认使用当前 `JAVA_HOME`，例如 JDK 25）和已连接的设备或模拟器。启动脚本会在 Android SDK 缺少 CMake 3.31.6 及以上版本时自动安装官方包（AGP 默认的 CMake 3.22.1 内置 Ninja 不支持 Windows 长路径）。生成的工程不入库，平台配置在 app.json 维护，CMake 版本由 `plugins/withCmakeVersion.cjs` 选择：优先用 Android SDK 中已安装的最高兼容版本（≥ 3.31.6 且主版本 ≤ 4），可用 `EXPO_ANDROID_CMAKE_VERSION` 覆盖。仅启动 Metro 可加 `--metro`。手机端使用端口 5174。

- 模拟器访问本机开发后端可用 `http://10.0.2.2:8000`，真机调试启动脚本会自动执行 `adb reverse tcp:8000 tcp:8000`，登录页默认地址为 `http://127.0.0.1:8000/api/v1`。
- 线上填 HTTPS 地址，自动补齐 /api/v1。开发者快捷登录仅用于本机开发后端。Android 登录按云端配置加载人机验证。扫码使用应用内相机界面，支持手电筒和前后摄像头切换。

## 移动端模块

包含以下页面与主要功能：

- 底部导航：默认显示首页、待办、文章、我的；「我的 → 设置 → 底部导航」可选 3~5 个标签并调整顺序。
- 首页：公开博客（文章/动态信息流、分类、搜索、排序、归档、公告、文章与动态详情、评论）。未登录时默认进入游客模式浏览首页，需要个人数据的功能会提示登录。
- 「我的」页右上角提供扫码登录、深色/浅色切换与设置入口；未登录时展示游客身份和登录按钮。
- 「我的」入口按「常用」「博客管理」「文件与自动化」「设备与系统」分组：涵盖博客、待办、动态、文章、资料库、账单、博客管理、公告管理、友链管理、赞赏管理、评论管理、文娱、音乐播放器、文件管理、文件协议（WebDAV/S3/Git）、定时任务、访问记录、AI 管理、工具、数据统计、账号与安全、手机使用、推送管理；全站搜索已合并到首页的搜索范围切换。扫码登录在顶部按钮，消息推送改为设置页内的开关，音乐播放器、账号与安全及系统设置（拆分为全站与展示、静态生成、认证与登录、数据备份）并入设置页。
- 设置：采用与「我的」页相同的分组卡片样式，包含主题设置（明暗模式与色相滑块）、「我的」页图标模式开关（关闭为列表，开启为四列图标网格）、底部导航（左侧拖动排序）、消息推送开关（未授权时引导到系统通知设置）、音乐播放器、账号与安全，以及分组的全站与展示、静态生成、认证与登录。
- 接口地址按构建类型固定：Debug 版使用 `http://127.0.0.1:8000/api/v1`，Release 版使用 `https://api.sakurakugu.com/api/v1`，不再在应用内切换接口环境。

公开博客新增页面、文章编辑器仍保持手机端原有范围。工具里的图片编辑、格式转换与拼接在本机完成，支持 JPG 与普通 PNG；「房间直传」使用 `react-native-webrtc` 的 DataChannel 和云端 WebSocket 的设备令牌 Bearer 鉴权，需要重新构建 Android 开发包或正式包，不支持 Expo Go。

新增模块按需读取云端，离线快照目前仅覆盖待办。上传附件会立即写入云端，取消编辑不会删除已上传文件。
Android 原生桥接由 plugins/withPhone.cjs 注册，推送 Java 源码和通知图标位于 plugins/android 下。修改原生插件后在 apps/mobile 执行 `npx expo prebuild --platform android --no-install --no-clean` 再构建（不要省略 `--no-clean`，否则会清空 android 目录并丢掉构建缓存，导致全部原生代码重新编译）。仅使用 Expo Go 无法运行这些能力。

## 打包与签名

`python tools/1.启动项目.py --apk` 默认构建 4 个架构合并的 Release 包，支持 `--debug`、`--release` 和 `--all` / `--x86-all` / `--arm64-all` / `--x86` / `--x86_64` / `--arm-v8a` / `--arm-v7a` 架构档位，产物归档在 `apps/mobile/.cache/apk/<debug|release>/architectures/`。加 `--install` 可在构建完成后通过 adb 直接安装到已连接的 Android 设备（按设备架构选择对应 APK）。

Release 签名从 `apps/mobile/.env` 的 `ANDROID_SIGNING_STORE_FILE`、`ANDROID_SIGNING_STORE_PASSWORD`、`ANDROID_SIGNING_KEY_ALIAS`、`ANDROID_SIGNING_KEY_PASSWORD`（可选 `ANDROID_SIGNING_STORE_TYPE`）读取，由 `plugins/withAndroidBuild.cjs` 注入 `android/app/build.gradle`。未配置签名时输出未签名 Release 包。Debug 包使用 `.dev` 后缀并使用 debug.keystore，运行时仍连接 Metro 开发服务（`--phone --metro`）。

构建脚本同步 Android 工程时使用 `--no-clean` 保留已有产物与 Gradle 构建缓存，并跳过与产物无关的 Release lintVital；增量构建会复用原生编译结果。应用图标在 `assets/icon.png`，Android 自适应图标前景在 `assets/adaptive-icon.png`（背景 `#FDECF2`）。

## 边界与检查

通过类型导入复用待办、认证等契约。手机端自行管理导航、表单、请求与本地存储。SecureStore 持有设备会话，AsyncStorage 存放非加密待办快照和偏好。缓存按服务、用户和会话隔离。启动、回到前台和下拉时刷新。写入等待云端确认，超时后先刷新核对，避免重复创建。没有离线写入队列。

在本目录运行 `npm test` 检查请求契约和缓存逻辑，安装依赖后运行 `npm run typecheck`。真机需检查浅色与深色状态栏、手势与三键导航、键盘弹出时的保存操作、系统返回、重启后离线读取及账号切换。
