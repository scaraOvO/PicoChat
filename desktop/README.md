# PicoChat Desktop 0.11

macOS 和 Windows 共用 Rust、GPUI 0.3、GPUI Component 与 Tokio 客户端。界面由 GPUI 原生绘制，Lucide 图标、PicoChat 徽章和好友码生成器随包提供。网络使用 v0.11 的 HTTP JSON 接口和 /live WebSocket，凭据由系统钥匙串或 Windows 凭据管理器保存。默认服务为 https://pico.xym.one 。自部署可在启动前设置 PICO_SERVER 为 HTTPS 站点根地址，本地开发可用 http://127.0.0.1:18787 。

## 桌面预览版

- 界面采用网页版的导航栏、会话筛选、聊天气泡与双栏设置。登录和空会话插画来自 web/main.jsx、web/material.jsx，随包嵌入。原生控件的字体与渲染会随操作系统变化。
- 个人设置支持跟随系统、浅色、深色、六款主题色和紧凑排列。外观偏好保存在本机。⌘/Ctrl + K 搜索会话，⌘/Ctrl + / 搜索聊天，Esc 收起当前面板。
- 建群时可按昵称、用户名或 UID 筛选并勾选好友。点击会话顶部的群公告查看全文。

- 登录注册、好友申请和审批、创建群聊、会话筛选和置顶、未读计数、聊天记录增量更新和断线重连。
- 回车发送，在消息旁打开操作菜单，双击文本点赞，双击对方头像拍一拍。支持编辑、引用、撤回、删除、收藏、多选及多表情回应。搜索范围为已加载的当前聊天。
- 默认私密输入。打开输入框旁的眼睛可以分享当前草稿和选区。粘贴后返回私密模式。群聊只发送输入提示。
- 支持图片预览、文件传输、好友码、徽章佩戴、临时状态、好友空间、共享待办和倒计时。切换会话会保留未发送文本，退出账号时清除。
- Windows 关闭窗口会最小化，可用托盘菜单打开或退出。需要可用的 Direct3D 11 适配器。Mac 可用 ⌘Q 退出。
- 个人设置提供头像、登录设备、改密、应用锁、系统通知和聊天记录导入导出。应用锁在窗口失焦时生效。
- 加号菜单支持语音、一起听、好友名片、投票、提醒成员、剧透和定时发送。点击录音，再次点击发送，离开录音面板、切换窗口或达到 60 秒会取消录音。位置和天气支持城市搜索和手填坐标，地图通过外部链接查看。
- 会话设置提供背景图片、邀请成员、群资料管理、群文件和成员管理。

## 构建

在仓库 desktop 目录使用 Rust stable 1.101 或更新版本，保留 Cargo.lock。首次构建需要下载依赖，依赖已缓存后可给 Cargo 添加 --offline。

```sh
cargo test --locked
cargo build --locked --release
```

macOS 安装 Xcode Command Line Tools 后执行 ./package-mac.sh。脚本按当前架构生成 ad hoc 签名应用及 dist 目录下的 ZIP。Windows 请在带有 MSVC、Windows SDK、rc.exe 和 fxc.exe 的 x64 开发者终端运行上述 Cargo 命令。输出文件为 target/release/picochat.exe。也可从 GitHub Actions 手动启动 Windows GPUI 工作流。

从 macOS 交叉构建 Windows x64 时使用 x86_64-pc-windows-gnu 工具链和 LLVM-MinGW。按 gpui_renderer_d3d11 0.3.0 的 build.rs 用 Windows SDK fxc.exe 编译同版本 shaders.hlsl 的 16 个着色器，将 GPUI_SHADERS_DIR 指向其输出目录。请勿使用空的调试占位文件。交叉编译产物仍需在 Windows 实机检查图形与托盘。


## 安装包

在 desktop 中完成 Release 构建后，macOS 运行 `./package-dmg.sh` 生成带 Applications 快捷方式的 DMG。Windows 安装 NSIS 3 后运行 `makensis setup.nsi`，生成按当前用户安装的程序，支持从系统设置卸载。交叉构建时可通过 NSIS 的 BINARY 宏指定可执行文件绝对路径。打包前确保仓库根目录存在 dist 文件夹。安装包未公证或商业签名。
