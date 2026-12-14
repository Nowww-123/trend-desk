# Trend Desk 热门视频工作台

**[直接打开在线工作台](https://nowww-123.github.io/trend-desk/)** · [下载 Chrome 插件](https://nowww-123.github.io/trend-desk/plugin.zip)

Trend Desk 把 Jump on the Trend 的公开趋势目录整理成一个可搜索的视频库。你可以按分类、时长、播放量或收录时间筛选，在同一个窗口里对比不同作者的版本。仓库也包含一个可以独立使用的 Chrome 下载插件。

## 在线版

在线版默认显示全部视频，点击「热门趋势」可单独查看源站热门。封面和视频由原站提供。GitHub Actions 按每 6 小时一次的计划更新目录，并优先更新热门的同款信息，其他条目分批补齐。浏览器刷新按钮只重新读取已发布的目录。目录抓取失败时保留上次发布的页面。

点击下载图标后，选择「打开 MP4」，通过播放器菜单下载或右键另存为。安装 v1.1 及以上的 Chrome 插件可以直接在公开工作台点击下载。插件会打开一个临时的来源标签页，在详情页核对视频版本，使用原站的下载链接。没有匹配时可手动保存。使用前请确认对素材的使用授权。

公开版只发布网页、公开目录和插件。团队登录、媒体缓存和手动触发采集由下方的本机版提供。各个地址的收藏分别保存在当前浏览器中。

## 快速启动

安装 Node.js 22 或 24 和 Git，在终端运行以下命令。

```sh
git clone https://github.com/Nowww-123/trend-desk.git
cd trend-desk
npm ci --ignore-scripts
npm start
```

打开 [本机工作台](http://127.0.0.1:4317/)。首次启动会联网同步目录并依次缓存热门主视频。首页展示「热门趋势」，点「全部视频」可查看全库，列表每次加载 24 条。按 Control+C 停止服务。

仓库不包含视频和目录快照。想先浏览目录、需要时再下载，可在 macOS 或 Linux 上运行 `TREND_CACHE_TOP=0 npm start`。运行 `npm test` 可使用本地测试数据验证采集和播放接口。

## 只想保存一条视频

工作台里点卡片右下角的下载图标即可保存主视频。点封面进入详情，可以切换作者版本、检查已缓存文件的音轨，再点「下载视频」。收藏保存在当前浏览器里。

在 Jump on the Trend 网站直接下载时，解压 `Trend-Desk-Chrome.zip`，在 Chrome 地址栏输入 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的文件夹。保留这个文件夹。刷新[示例详情页](https://jumponthetrend.app/trends/wassup-been-a-minute-ai-trend/)，点右下角的「趋势视频下载」。如需停用，回到扩展程序页关闭开关或移除插件。

插件可以单独使用。它只在 Jump on the Trend 趋势页面和上方链接的公开工作台执行，读取详情页公开列出的站内 MP4，优先使用有声主片。同款预览可能没有音轨。请另行核实画面、肖像和音乐的广告使用授权。

## 同事一起使用

1. 在接入可信办公内网的 Mac 上，双击 `开启内网共享.command`。已有共享服务时会打开本机口令页。
2. 在这台 Mac 打开[团队口令页](http://127.0.0.1:4319/)，把页面内显示的内网地址、账号和随机口令发给同一子网的同事。口令页本身只有这台电脑可以访问。
3. 同事使用浏览器访问内网地址，用户名为 `team`。无需安装插件。登录凭据在内网使用 HTTP Basic 传递，请仅在可信网络使用，避免映射到公网。
4. 服务所在的 Mac 需保持开机、联网、唤醒。按 Control+C 结束终端中运行的服务。重启共享会产生新口令。换网络时重新开启并查看最新地址。若跨设备连不上，请检查是否在同一子网、Wi-Fi 是否隔离设备和 Mac 防火墙是否允许 Node 接收入站连接。

在 Mac 上，单人使用可以双击 `启动工作台.command`。本机与内网模式可分别启动，团队使用只需开启内网共享。缺少依赖时启动脚本会联网执行 `npm ci --ignore-scripts`。

## 同步和缓存

- 数据来自[公开趋势目录](https://jumponthetrend.app/trends/)。热门按站点的 Top trends 标记。分类可交叉，播放量取站点估算值。「最新收录」按工作台首次发现时间排序。
- 服务运行时每 6 小时同步，过期启动时立即补同步。同步失败保留上次目录，15 分钟后重试。页面右上角刷新按钮可手动同步。未设置电脑登录时自启。
- 自动逐条缓存热门主视频，其他视频及同款在播放或下载时缓存。`data/feed.json` 为当前目录，`data/detail/` 保存作者和版本，`data/media/` 缓存媒体。每次成功同步时清理超过约 2 GiB 的旧媒体缓存。需要长期保留的文件请通过下载按钮另存。
- 若要从源代码启动，进入工作台目录，使用 `npm ci --ignore-scripts`、`npm test`、`npm start`。内网模式用 `node team.mjs`。本机模式支持 `TREND_HOURS` 指定同步间隔（最少 1 小时），`TREND_CACHE_TOP=0` 关闭预取。`npm run sync` 仅更新磁盘目录。

## 选用的工具

采集端使用 [Cheerio](https://github.com/cheeriojs/cheerio) 解析公开目录与详情页，Node.js 负责定时同步和文件缓存。Chrome 插件与采集端共用 `extension/media.js`。修改插件后可以进入 `extension` 目录运行 `zip -X ../Trend-Desk-Chrome.zip manifest.json media.js panel.js desk.js bridge.js`，更新工作台提供的插件包。

## 许可证

工作台和浏览器插件的源码采用 [MIT 许可证](LICENSE)。第三方视频、图片、音乐和网站内容由各自的权利人授权。使用前请核对来源网站的使用条款和素材授权范围。
