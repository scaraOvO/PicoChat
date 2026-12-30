# PicoChat

PicoChat 是一款支持 Web、Android、iOS、macOS 和 Windows 的即时通讯应用，适合个人或小团队用 Docker 在单台服务器上部署。

- **私聊**支持逐字预览、退格同步、好友备注和隐身。草稿在发送前就会传给对方，不写入消息库。
- **群聊**只显示正在输入的成员头像，最多叠放三个。群主和管理员可按权限管理成员。
- **账号与记录**支持数字 UID、好友审批、头像、签名、徽章和带签名的 JSON 聊天备份。

## 原生桌面预览版

[打开 Rust + GPUI 工程和构建说明](desktop/README.md) · [下载 v0.11](https://github.com/scaraOvO/PicoChat/releases/tag/v0.11)

macOS Apple Silicon 和 Windows x64 共用原生桌面代码，支持深浅色、聊天、消息操作、名片和互动卡片。Windows 提供托盘菜单。旧版桌面工程仍保留。

## 网页、iOS 与 Android 聊天操作

- 点开聊天图片可缩放、切换已加载的图片。在消息菜单中选择「多选」，每次最多处理 50 条消息。删除只影响自己的记录。
- 在聊天内搜索后，可跳到上一条或下一条结果。私聊开启打字机后，对方可以看到草稿中的选区和光标。
- 个人设置支持 30 分钟、1 小时、4 小时或 24 小时的临时状态。好友专属空间（Android 在私聊会话设置中进入）支持双方各留一条 180 字以内的留言，可修改或清除自己的留言。

## 版本与好友码

在网页「个人设置」、iOS「我 → 设置」或 Android「我」查看版本与 Git 提交前八位。发布包从对应源码构建，Git 归档通过 `web/revision.txt` 传递提交号。自部署推荐运行 `./deploy.sh`，手动构建 Docker 镜像时可通过 `--build-arg PICO_COMMIT="$(git rev-parse HEAD)"` 指定版本。无法识别提交时显示 `local`。

iOS 和 Android 的「我 → 我的名片」可以离线生成好友二维码。Android「添加好友 → 从相册识别好友码」只接受当前服务的好友链接，确认资料后再发送好友申请。

## SVG 徽章

![PicoDev](Assets.xcassets/Badges/badge-picodev.imageset/picodev.svg)
![Tester](Assets.xcassets/Badges/badge-tester.imageset/tester.svg)
![Bot](Assets.xcassets/Badges/badge-bot.imageset/bot.svg)

- 管理员打开「管理后台」，点用户名旁的「徽章」或奖章图标，勾选后保存。取消勾选会收回该徽章并立即摘下。徽章仅作展示，不授予账号权限。
- 用户在网页「个人设置 → 我的徽章」或 iOS「我 → 我的徽章」选择佩戴一枚、多枚或全部摘下，保存后跨设备同步。新授予的徽章默认不展示，其他用户仅能看到已佩戴的徽章。
- v0.11 可选择 PicoDev、Tester 和 Bot，大小写固定。授权接口使用区分大小写的编号 `picodev`、`tester`、`bot`。移除站长徽章不影响账号管理权限。

## 界面和操作

- 网页在个人设置、iOS 在「我 → 外观与主题」选择六种主题色、浅色或深色模式和紧凑排列。外观保存在本机。消息列表提供全部、未读、群聊三项筛选。置顶仍可在会话设置中操作。
- 网页与 iOS 在当天第一条消息、跨天或相隔至少五分钟时显示时间。网页悬停或打开消息菜单、iOS 长按可查精确时间。
- 每条消息每人可添加最多 12 种回应。点击已有表情加入计数，再点取消自己的回应，其他表情保持不变。旧客户端只显示每人的一个回应。自建服务需同步更新服务端。

- 网页个人设置可选浅色、深色或跟随系统，支持安装到桌面。浏览器未提供安装弹窗时，可从浏览器菜单添加。标签页标题显示未读数，不计入免打扰或隐藏会话。
- 桌面网页拖动会话列表右边缘调节宽度，双击恢复默认值。点击私聊顶部姓名打开资料抽屉。悬停消息可引用、点赞或收藏。拖入文件或粘贴截图后先预览，确认发送后才上传。
- 网页按 Ctrl + K 搜索会话与操作，Ctrl + Shift + F 查找聊天记录，Ctrl + / 查看快捷键，Esc 关闭当前面板。Mac 使用 ⌘ 替代 Ctrl。
- iOS 的输入框自动增高，展开可全屏编辑。拖动消息列表可收起键盘。单击聊天头像查看主页，双击拍一拍。长按气泡可查看预览和表情快捷栏。iOS 26 使用原生 Liquid Glass，早期系统使用材料背景。

### 离线使用

网页版的快捷搜索、菜单定位、数字动画和提示组件随应用一起打包，运行时不依赖外部 CDN。使用 HTTPS 或 localhost，首次联网打开并登录，等待页面与会话缓存完成。断网后可重新打开网页，筛选会话、搜索本地会话与操作、阅读已缓存的消息。iOS 使用系统原生组件。登录、发送消息、同步、下载未缓存的附件和地图等远程数据仍需联网。

## Web 和 iOS 聊天与隐私

- 同一人两分钟内的消息紧凑排列。横滑普通消息可引用回复。
- 初次打开会话加载最近 40 条，点击顶部按钮查看更早记录。网页用 IndexedDB 和 Service Worker，iOS 用 SQLite。已登录设备可以离线打开已缓存的会话和最近 40 条消息。附件需要联网读取。搜索历史时会加载更多记录。缓存按登录会话隔离，设备可能清理缓存，离线数据也可能尚未反映其他设备的撤回。
- 私聊设置中的好友主页显示双方互动统计、聊天火花和共同相册。按北京时间统计双方都发过消息的连续日期，今天还没互聊会保留昨天的连续天数。相册展示当前用户可见的普通图片，每次读取 30 张。
- 双方打字机都开启时显示共享标识，并同步光标、录音或选图状态。命中验证码等关键词或连续数字时切换为本次隐私输入。检测有误判和漏判，触发前的字符可能已经传出。输入敏感文字前请先切换隐私输入。
- 网页在「个人设置 → 应用锁」设置本机口令，切换到后台或重新打开时锁定。iOS 在「我 → 设置 → 应用锁」开启，使用系统身份验证。应用锁用于遮挡界面，不能防止拥有本地存储访问权的人读取登录信息。

### 密聊的使用范围

在聊天加号中打开「密聊」。一方生成随机密钥，双方通过其他可信渠道交换并妥善保管，在同一会话的密聊窗口输入该密钥。请勿在普通聊天中发送密钥。关闭窗口后需要重新输入，服务端无法替你找回。群成员变更时请重新生成并分发新密钥。

仅密聊窗口发送的文字、文件名和文件内容使用端到端加密。网页使用 Web Crypto，iOS 使用 CryptoKit，采用 AES-256-GCM，每个附件使用独立随机密钥。密聊不共享草稿。服务器仍可见会话成员、时间、密文长度等元数据。普通消息、普通语音、实时打字、共写和旧记录仍由服务端处理明文。共享密钥方案没有独立的成员身份签名、自动轮换或前向保密，持有密钥的人可解密同一会话用该密钥发出的旧消息。请仅在可信设备和可信网页版本中使用。

## Web 和 iOS 新功能

- 点聊天输入栏的加号可发送共写卡片、共享待办、倒计时、位置或天气。共写会自动保存，支持合并不同位置的修改。若改动重叠，请在卡片内核对并选择版本。每张共写卡片最多 4000 个 UTF-16 单元。
- 网页和 iOS 支持地图选点，点「当前位置」才申请定位。发送位置会分享选中点的经纬度。网页通过 Leaflet 加载 [OpenStreetMap](https://www.openstreetmap.org/copyright) 地图瓦片，iOS 使用 MapKit。自部署请遵守[瓦片使用政策](https://operations.osmfoundation.org/policies/tiles/)。
- 天气卡片会根据选点自动获取当前天气，失败可重试或手填。客户端将查询坐标四舍五入至两位小数，服务端向 [Open-Meteo](https://open-meteo.com/en/docs) 查询并缓存 10 分钟。发给聊天对象的是地点名和天气快照，不包含查询坐标。默认公共接口限非商业使用，请查阅[使用条款](https://open-meteo.com/en/terms)。
- 群主和管理员可以从群详情的头像区点「＋」，搜索并多选好友邀请入群。
- 选择剧透后再打字，本次文字不参与私聊实时预览。点击气泡即可揭示。剧透只遮挡界面，服务端、接收方和聊天备份仍有正文。长按自己发送的文字或使用消息菜单可编辑。双方同时开启打字机并输入时显示默契提示，内容一致时显示心有灵犀。
- 语音最长两分钟，可试听后发送。网页麦克风需要 HTTPS 或本机环境。一起听支持上传不超过 8 MiB 的 MP3、M4A、WAV 文件。双方主动加入后，共享播放、暂停和进度。网络延迟、设备时钟和浏览器播放许可可能影响同步。
- 在个人主页展示好友码，在添加好友页选取二维码图片。聊天中可以发送自己或好友的名片，添加仍需审批。从私聊设置进入好友主页查看双方消息、语音、回应和聊天日数。
- 服务端保持单实例运行。首次打开会话时载入历史，后续刷新通过版本标识只读取变化的消息。服务重启或错过超过变更窗口的更新时自动重新加载。无需迁移 MongoDB。旧客户端只能看到部分新卡片的摘要。

## 链接卡片

v0.3 在 Web、Windows、macOS、iOS 和 Android 的聊天中显示链接卡片。发送 HTTP 或 HTTPS 链接即可使用，单条消息最多预览三个不同的地址。也支持以 www. 开头的链接和 GitHub、X、YouTube、Bilibili、b23.tv 等常用域名的无协议分享链接。

- 服务器优先读取视频或帖子的公开数据，再尝试 Open Graph、Twitter Card、网页标题和摘要。封面无法加载时仍可打开原链接。登录限制、站点屏蔽和网络可达性会影响预览。
- 查看卡片时，服务器可能访问链接、重定向地址及其封面资源，目标网站会收到请求。请勿在聊天中分享一次性登录链接或含密钥的 URL。客户端无需直接向第三方请求封面。实时草稿、阅后即焚和已撤回消息不生成卡片。
- 解析接口需要登录和消息访问权限，仅支持标准端口的公网 IPv4 目标。预览有大小、并发和时限控制，结果暂存在应用进程内。升级时重新构建 app 容器并更新客户端，无需修改数据库。
- 在本地运行 `node --test tests/links.mjs`。启动下文的隔离测试环境后，可用 `node tests/link-chat.mjs` 检查权限和窄屏卡片。

## 技术栈

| 部分 | 技术 | 用途 |
| --- | --- | --- |
| Web | React 19、Lucide、esbuild | 响应式聊天界面和管理后台 |
| Android | Kotlin、Jetpack Compose、Material 3、OkHttp | 原生界面与 WebSocket 实时通信 |
| Apple | SwiftUI、Observation、URLSession | iOS 17+ 和 macOS 14+ 原生客户端 |
| Windows | Electron、Electron Packager | Win11 风格桌面窗口，加载服务端网页 |
| 服务端 | Node.js 24、Express 5、ws | HTTP API、WebSocket 在线状态和实时输入 |
| 数据库 | MongoDB 7 | 用户、好友关系、会话和聊天记录 |
| 对象存储 | [SeaweedFS](https://github.com/seaweedfs/seaweedfs)、AWS SDK for JavaScript | 通过 S3 接口保存头像 |
| 部署 | Docker Compose、Caddy 或 Nginx + Certbot | 容器编排、HTTPS 和 WebSocket 代理 |

## 部署教程
 
### 1. 本机启动

准备 Git、Docker、支持 `up --wait` 的 Docker Compose 和 OpenSSL。以下命令适用于 Linux、macOS 或 WSL。仅部署服务端和网页时无需在宿主机安装 Node.js。

```sh
git clone https://github.com/scaraOvO/PicoChat.git
cd PicoChat
./deploy.sh
docker compose ps
curl -fsS http://127.0.0.1:8787/health
```

看到 `ok` 后访问 [本地网页版](http://localhost:8787)。首次启动会生成仅当前用户可读写的 `.env`，后续部署沿用已有配置。

| 配置 | 用途 |
| --- | --- |
| `SECRET` | 自动生成，用于对象存储认证和聊天备份验签，请妥善备份 |
| `ADMIN_CODE` | 首次初始化站长时使用，已有管理员后失效，请勿公开 |
| `PORT` | 默认 8787，例如 `PORT=8788 ./deploy.sh` |
| `BIND` | 默认 127.0.0.1，仅监听本机 |
| `DOMAIN` | 执行部署脚本时通过环境变量传入，启用 Caddy |

### 服务器管理

全新实例请在公开服务前，先在网页注册页展开「初始化站长」，输入服务器 `.env` 中的 `ADMIN_CODE`。已有管理员后，注册码无法再授予权限。升级时，唯一且未停用的管理员自动成为站长。若原有多名管理员，请在 MongoDB 的 picochat 库中核对目标账号后执行 `db.users.updateOne({_id: 目标数字UID, admin:true, banned:{$ne:true}}, {$set:{siteOwner:true}})`，其余管理员保留原权限。

- 站长在网页侧栏打开盾牌图标，搜索用户名或 UID 即可任免服务器管理员。服务器角色与群管理权限独立。
- 默认开放注册。仅站长可以切换测试模式。开启后，新申请需在「待审核」中通过才能登录。拒绝会删除该申请并释放用户名和邮箱。关闭测试模式不自动放行已提交的申请。
- 站长和管理员都可审核、管理普通账号与徽章，并查看最近 200 条管理操作。点击刷新获取最新队列。

### 2. 域名和 HTTPS

选择一种代理方式即可。以下命令均在仓库根目录执行。

**使用 Caddy 自动申请证书**。把域名的 DNS 记录指向服务器，确保 80 和 443 端口对外开放且未被其他服务占用。将示例域名替换为你的域名。

```sh
export DOMAIN=chat.example.com
./deploy.sh
curl -fsS "https://$DOMAIN/health"
docker compose -f compose.yaml -f compose.https.yaml ps
```

**复用已有 Nginx**。先配置域名和证书，参照 [站点模板](ops/pico.nginx) 替换域名及证书路径。让 Nginx 转发到本机 8787 端口，保留 WebSocket 升级头并覆盖客户端传来的 `X-Forwarded-For`。以下配置启用一层可信反向代理，并对容器设置内存上限。

```sh
COMPOSE_FILE=compose.yaml:compose.production.yaml ./deploy.sh
# 安装站点配置后，在服务器执行
sudo nginx -t && sudo systemctl reload nginx
```

### 3. 更新、排障与备份

- 更新时执行 `git pull --ff-only`，再用与首次部署相同的环境变量和命令运行脚本。
- 本机部署可用 `docker compose logs --tail=100 app mongo storage` 查看日志。使用额外 Compose 文件时，管理命令也要传入相同的文件组合。
- 页面可打开但实时状态异常时，检查代理是否允许 `/live` 的 WebSocket 升级。数据库和对象存储仅在内部网络提供服务。
- `docker compose down` 默认保留数据卷。完整迁移时请一致性备份 `db`、`objects` 和 `.env`。Caddy 模式还需备份 `certificates` 和 `caddyconfig`。不要将密钥或聊天记录提交到 Git。

## 客户端

| 平台 | 构建与连接 |
| --- | --- |
| Web | 部署时自动构建，直接打开服务地址 |
| iOS / macOS | 在 Xcode 打开 `PicoChat.xcodeproj`，选择模拟器或 My Mac。真机需选择 Team 并配置唯一的 Bundle Identifier。可在本地 `LocalSigning.xcconfig` 中设置 `DEVELOPMENT_TEAM` |
| Android 8.0+ | 用 Android Studio 打开 [android](android)，安装 SDK Platform 37、Build Tools 36.0.0，选择模拟器或真机运行 app 模块。命令行在 android 目录执行 `./gradlew assembleDebug`，输出为 `app/build/outputs/apk/debug/app-debug.apk` |
| Windows 11 x64 | 安装 Node.js 24+ 后运行 `npm ci` 和 `npm run windows`。在 `dist/PicoChat-win32-x64` 下新建 `server.txt`，写入 HTTPS 根地址，再运行 `PicoChat.exe`。未配置时默认连接本机 8787 |

**自托管注意事项**：Apple 客户端默认连接 `https://pico.xym.one`。请在登录页点齿轮，先改为自己的服务地址，再登录或注册。iPhone 模拟器可用 Mac 的 `http://localhost:8787`，真机请使用 HTTPS 域名。Apple 客户端将登录令牌保存在系统钥匙串。

Android 默认连接 `https://pico.xym.one`。自托管时，在 [Session.kt](android/app/src/main/java/chat/picochat/client/Session.kt) 修改 `SERVER` 为自己的 HTTPS 根地址后重新构建。切换服务前先退出原账号。Android 首版使用前台 WebSocket，后台离线推送尚未接入。账号与安全、消息管理、聊天记录、输入与隐私在「我」页分组呈现。

Apple 和 Android 客户端可点击输入区右上角展开编辑，收起后保留草稿。Mac 在普通模式用 Return 发送、Shift + Return 换行。展开后 Return 换行，点击箭头发送。iOS 26 和 macOS 26 使用 SwiftUI 原生玻璃效果，旧系统使用系统材质。

iPhone 底部依次为消息、好友、我。右上角加号可搜索、添加好友、创建群聊，管理员还能进入管理后台。在「我 → 设置 → 打字机」可关闭私聊草稿收发。Mac 在个人设置中打开「设置」。开关按账号同步，不影响群聊输入状态。

## 消息与会话

- **打字机 Pro**。私聊支持逐字更新、删除、光标和发送过渡。在输入前长按眼睛按钮可将这一条设为隐私输入。粘贴会清掉已显示的草稿，并将本条后续输入一并隐藏。已经被对方看到的文字无法收回。全局或单独好友关闭打字机后，服务端停止转发双方草稿。
- **消息操作**。双击点赞，长按或点网页气泡上的省略号可回应、复制、引用、转发、收藏、撤回或删除。删除仅对自己生效。点击加号可发文件、照片、视频或设置定时。网页版和 iOS 在表情面板中添加自定义表情，回应显示在气泡下方，撤回以系统提示显示。网页私聊和群聊中，单击消息旁的头像查看资料，双击头像只发送一次拍一拍。私聊顶部的头像也支持这两种操作。
- **聊天背景**。网页版和 iOS 在会话设置上传图片后，背景会同步到自己的设备。私聊可邀请好友预览，接受后对方才会使用这张图。之后更换背景需重新邀请。选择默认或纯色可移除自己的图片背景。
- **功能调整**。从 v0.7 起，网页版和 iOS 暂停实时共写、密聊、碰一碰和阅后即焚，旧客户端接口保留。
- **阅后即焚（旧客户端）**限文字。请在输入前开启。接收方主动打开时，服务器为该账号提供一次明文，界面 10 秒后关闭。普通记录、导出、收藏和转发不包含正文。群成员分别计次。此功能不能阻止截屏或外部记录。
- **回执与同步**。回执按账号合并。群聊有人确认送达即显示已送达，全员确认阅读后显示已读。新客户端按当前打开的前台会话确认阅读。置顶、隐藏、免打扰、背景色、好友分组与打字机偏好跨设备同步。聊天天数按东八区有消息的自然日累计。
- **群管理**。群主和管理员可修改群公告、介绍和头像，重置邀请链接、展示二维码、审批申请、全员禁言、定时禁言、置顶消息和查看最近 300 条管理记录。仅群主能转让群主、任免管理员或管理其他管理员。成员可设置自己的群昵称、发起投票、查看群文件、@成员。@所有人限管理人员。
- **文件限制**。原件最大 8 MiB，单个表情和群头像最大 2 MiB。每个账号的附件累计上传上限为 512 MiB。撤回、删除消息不自动回收存储。服务器按会话权限提供下载，文件预览取决于系统支持的格式。JSON 聊天备份不含附件二进制。
- **登录与设备**。令牌有效期 30 天，活跃时滚动续期。设置中可修改密码、查看会话和下线其他设备。改密会使其他会话失效。邮箱仅检查格式及重复，不发送验证邮件。

## 通知与可选 APNs 配置

Windows 点击关闭按钮后常驻系统托盘。单击托盘图标或再次启动程序可恢复窗口，悬停查看未读数，右键可查看服务状态或退出。

Web 和 Windows 在客户端保持运行且授权通知后通过 WebSocket 接收通知。Mac 客户端运行时使用系统通知。iOS 默认构建支持个人团队签名，使用本地通知，不申请 APNs 权限。仅在需要离线推送且开发团队支持 Push Notifications 时执行以下步骤。

1. 在 Apple Developer 中为自己的 App ID 启用 Push Notifications，配置签名及描述文件。在 Xcode 中确认应用的 Bundle ID、Team 和推送环境。在本机的 `LocalSigning.xcconfig` 末尾单独添加一行 `#include "Push.xcconfig"`，启用真机推送权限和注册代码。开发环境为默认值，分发时在该行之后设置 `PICO_PUSH_ENV = production`。移除 include 即可恢复个人团队签名。
2. 在服务器上将 APNs 签名密钥放在仓库之外，仅允许部署管理员和容器用户读取。在本地私有的 `.env` 中填写以下变量。请勿提交密钥或环境文件。

```dotenv
APNS_KEY_ID=你的密钥编号
APNS_TEAM_ID=你的团队编号
APNS_TOPIC=你的应用BundleID
APNS_KEY_FILE=/absolute/path/to/AuthKey.p8
APNS_PRODUCTION=0
```

3. 使用 Nginx 模式时运行以下命令。普通本机部署可删去中间的生产配置文件名及分隔符。

```sh
COMPOSE_FILE=compose.yaml:compose.production.yaml:compose.apns.yaml ./deploy.sh
```

4. 在真机设置页打开通知，锁屏后用另一个账号发消息。生产推送需匹配分发签名和生产推送环境，并将 `APNS_PRODUCTION` 设为 `1`。仅在模拟器构建成功无法确认 APNs 已经送达。

## 规则与限制

- UID 从 100001 起由数据库原子分配。用户名不区分大小写，限 1–24 位英文字母与数字。昵称允许汉字、英文字母和数字。密码 8–128 位。头像为 JPEG/PNG，最大 2 MiB。邮箱只验证格式及唯一性，未接入验证邮件。
- 好友申请需接收方同意。删除好友后双方列表同步移除。备注只自己可见。在线状态跟随连接，隐身对外显示离线。隐身时主动输入仍会发送输入事件。
- 私聊在发送前就会同步草稿，退格和清空也会同步。切换会话或超时清除预览，草稿不写入消息库。群聊仅转发是否输入，最多显示三个头像。群聊最多 200 人。群主可以任免管理员、管理成员和解散。管理员可以邀请自己的好友，禁言、解禁和移出普通成员。群主不能直接退出，其他成员可以退出。新成员可以看群历史。
- 个人设置导出当前会话的明文 JSON，包含签名。用同一部署、同一账号导入，按消息 ID 去重，可恢复个人清空的消息，不能恢复已解散群或已删除的好友关系。导入请求上限 12 MiB。清空只影响自己。删除好友不会物理销毁记录，重新加好友后可见此前未清空的记录。保护好明文备份。
- 当前没有端到端加密或多实例同步。消息历史按会话全量读取。服务端按单实例串行处理状态操作，大群和大规模并发上线前需做分页、容量及安全测试。

## 开发和测试

本地使用 Node.js 24+，先执行 `npm ci`。前端用 `npm run build`，Windows 用 `npm run windows`，Apple 双平台用 `./build-apple.sh`。Apple 构建脚本只编译 Mac 和模拟器，未做分发签名。输出在 dist/apple/Build/Products 下。首次运行部署脚本后，可在独立测试环境执行以下命令。浏览器测试需要 Chrome，Swift 测试需要 macOS 和 Xcode。

```sh
PORT=18787 docker compose -p picoqa up -d --build --wait
npm test
node tests/pro.mjs
node tests/social.mjs
node tests/social-web.mjs
node tests/next.mjs
node tests/desktop.mjs
node ui-test.mjs
node tests/chat.mjs
node tests/windows-tray.mjs
swiftc Session.swift PickedMedia.swift tests/Media.swift -o /tmp/pico-media-test
/tmp/pico-media-test
swiftc Session.swift tests/Native.swift -o /tmp/pico-native-test
/tmp/pico-native-test
docker compose -p picoqa down
```

测试使用独立卷并创建临时账号。服务端测试覆盖好友审批、私聊输入、群输入隔离、角色越权、禁言、移出、退出、解散、头像、隐身、聊天恢复及封号。浏览器测试模拟网页和 Windows 样式的两个会话。Swift 测试用实际 Session 客户端连接服务。

### 服务状态

打开 [服务状态](https://pico.xym.one/status) 或自建站点的 `/status`，查看接口、实时连接、数据库和文件存储的可用性。前两项计时来自浏览器（实时连接只检查 WebSocket 握手），后两项来自服务端。页面在前台每 10 秒刷新。

公开接口 `GET /api/status` 共享 10 秒的依赖检查结果。数据库与文件存储均正常时返回 HTTP 200，任一异常时返回 503。JSON 含 `ok`、`checkedAt`（毫秒时间戳）、`database` 和 `storage`，各依赖返回 `ok` 和成功时的耗时 `ms`。容器继续使用 `/health`。

状态页显示宿主系统可见的逻辑核心数、CPU 使用率、内存使用率、1/5/15 分钟平均负载、系统与应用运行时间、应用常驻内存，以及应用所在文件系统的空间使用情况。磁盘统计不代表独立数据卷的容量。CPU 和内存每 10 秒采样一次，趋势只保留在进程内最近 10 分钟，应用重启后重新累计。

公开接口的 `server` 字段返回这些统计，容量单位为字节，时长单位为秒。暂时无法采集的指标显示为「—」，不会影响服务健康判断。无需挂载宿主机目录或 Docker 套接字。

## 贡献者

- [@SuzumiTsuki](https://github.com/SuzumiTsuki) · 反馈了[选中图片后应用闪退的问题 #2](https://github.com/scaraOvO/PicoChat/issues/2)。
