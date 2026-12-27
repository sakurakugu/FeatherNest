# 栖羽移动端

React Native + Expo，优先验证 Android 的状态栏、键盘、返回手势和触摸交互。与旧版使用不同的 Android 包名，设备会话和本地数据独立。

## 开发

在仓库根目录执行 `python tools/1.启动项目.py --mobile`。首次启动会独立安装依赖，通过 Expo 生成 Android 工程并运行。需要 Node.js 24、Android SDK、JDK 17~25（默认使用当前 `JAVA_HOME`，例如 JDK 25）和已连接的设备或模拟器。启动脚本会在 Android SDK 缺少 CMake 3.31.6 及以上版本时自动安装官方包（AGP 默认的 CMake 3.22.1 内置 Ninja 不支持 Windows 长路径）。生成的工程不入库，平台配置在 app.json 维护，CMake 版本由 `plugins/withCmakeVersion.cjs` 选择：优先用 Android SDK 中已安装的最高兼容版本（≥ 3.31.6 且主版本 ≤ 4），可用 `EXPO_ANDROID_CMAKE_VERSION` 覆盖。仅启动 Metro 可加 `--metro`。新版和旧版都用 5174，不能同时占用。

- 模拟器访问本机开发后端可用 `http://10.0.2.2:8000`，真机调试启动脚本会自动执行 `adb reverse tcp:8000 tcp:8000`，登录页默认地址为 `http://127.0.0.1:8000/api/v1`。
- 线上填 HTTPS 地址，自动补齐 /api/v1。开发者快捷登录仅用于本机开发后端。Android 登录按云端配置加载人机验证。扫码支持 Google 扫码服务、相册本地识别与粘贴二维码内容。

## 移动端模块

首页可进入账单、动态、文章与资料库。「我的」还包含博客管理、数据统计、账号与安全、扫码登录、手机使用、消息推送和快捷标签设置。新增模块按需读取云端，离线快照目前仅覆盖待办。上传附件会立即写入云端，取消编辑不会删除已上传文件。

Android 原生桥接由 plugins/withPhone.cjs 注册，复用 apps/phone 中的推送 Java 服务与通知图标。删除旧端前需先迁出这些源文件。修改原生插件后在 apps/mobile 执行 `npx expo prebuild --platform android --no-install` 再构建。仅使用 Expo Go 无法运行这些能力。

## 边界与检查

仅通过类型导入复用待办和认证契约。手机端自行管理导航、表单、请求与本地存储。SecureStore 持有设备会话，AsyncStorage 存放非加密待办快照和偏好。缓存按服务、用户和会话隔离。启动、回到前台和下拉时刷新。写入等待云端确认，超时后先刷新核对，避免重复创建。没有离线写入队列。

在本目录运行 `npm test` 检查请求契约和缓存逻辑，安装依赖后运行 `npm run typecheck`。真机需检查浅色与深色状态栏、手势与三键导航、键盘弹出时的保存操作、系统返回、重启后离线读取及账号切换。
