# 安全与隐私决策记录

更新时间：2026-11-30

## 演唱会海报发布边界

本次海报档案仅发布站点所有者提供并明确批准的 15 张公开宣传海报，以及两条公开活动事实：周深 `2026-09-27`、鸟巢；FFOREVER `2026-10-06`、鸟巢。该批准只记录本次站点发布意图，不推断版权、再利用权或场馆授权；相关权利仍标记为“待确认”。

页面和资源不得包含票面、座位号、二维码、订单号、私人联系方式或实时位置线索。未来活动通常仍需经过单独的隐私与公开事实审核；本节只构成本次明确批准的例外，不是对其他活动的通用授权。

## 首页轮播纪念票窄例外（2026-11-08）

站点所有者于 2026-11-08 明确批准保留首页轮播第 10 张照片中的纪念票。该票面为纪念用途，不是真实入场凭证；票面编号由系统统一随机发放，不包含真实座位号、订单号、个人身份信息或实时位置信息。

该批准仅适用于首页轮播第 10 张照片及其已生成的响应式衍生图，不推广到任何真实票面、座位号、订单号、二维码、条码或入场凭证。本文件关于票面、座位号、二维码、订单号、私人联系方式与实时位置线索的通用禁止条款继续有效。

## 当前 CSP

所有 `html-src/*.html` 入口都使用同一组 meta CSP：

```text
default-src 'self'; base-uri 'self'; object-src 'none'; form-action 'self'; script-src 'self' '__THEME_BOOTSTRAP_HASH__'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self'; connect-src 'self'; manifest-src 'self'
```

- `script-src` 只允许同源脚本和由构建插件替换的 `__THEME_BOOTSTRAP_HASH__`，主题初始化脚本不会依赖 `unsafe-inline`。
- `style-src 'unsafe-inline'` 暂时保留，因为 Vue 组件会为指针光泽、进度和媒体状态写入元素级 CSS custom properties；GitHub Pages 不能提供可配置的 HTTP nonce header。
- 收紧 `style-src` 前，必须先把这些动态值迁移到可审计的 class/stylesheet 或完成 nonce/hash 方案，并重新运行所有页面的主题、交互和 CSP 检查。
- `img-src` 的 `data:` 仅服务于现有本地图像占位/媒体流程；没有远程图像域名白名单。

## 隐私与真实用户监测

本项目决定不接入第三方 analytics、tracker、广告脚本、RUM 上报或 Cookie banner。`yance-theme` 主题偏好使用 `localStorage`。`connect-src` 保持同源，站点不向外部端点发送访问数据。

裸根首页在浏览器端读取 `navigator.languages` 来决定是否显示语言建议。原始语言列表只用于当前判断，不写入存储，也不发送到网络。通过语言链接明确选择时，`sessionStorage` 的 `yance-locale` 保存所选站点语言。用户关闭提示，或在提示显示时离开首页或跳转到锚点，使用 `yance-locale-suggestion-dismissed` 记住这次关闭，随标签页会话失效。同一标志还可记录从站内链接返回裸根首页的本次关闭，供浏览器隐藏 referrer 时使用，下一份站点文档立即清除这个临时值。早期静态页头也记录明确选择，脚本随构建生成 CSP 哈希。旧版 `localStorage` 中有效的 `yance-locale` 作为已选语言只读处理。页面语言和索引元数据仍由 URL 决定。存储受限时，语言链接和当前页关闭操作仍可使用。

因此，Core Web Vitals 目前通过本地/CI Lighthouse 实验室采样和 Playwright 回归验证，而不是通过新增跟踪器获取真实用户数据。若未来需要真实用户监测，必须先单独确认数据字段、同意机制、保留期限、供应商和隐私政策，再修改 CSP 与发布清单。

## 发布审计入口

每次发布前执行：

```bash
npm run audit:assets
```

命令只读扫描 `public/assets` 的格式、尺寸、EXIF GPS、敏感元数据和可解码性；出现 GPS 元数据、敏感元数据或不可读文件时，命令返回非零并阻断发布。技术审计不检查可见票面、座位号、订单号、二维码或其他画面隐私内容，这些仍须人工审阅。版权、肖像、演出海报和第三方封面授权仍以[资源权利说明](asset-rights.md)中的人工确认状态为准。
