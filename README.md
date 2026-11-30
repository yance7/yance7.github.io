# Yance · Personal Archive

[English](#english) · [简体中文](#简体中文)

## English

[切换到简体中文](#简体中文)

This is my personal archive of academic work and honors, published research, and projects such as FreshEye and the AP Microeconomics notes. It also records the live shows I’ve attended.

[Visit yance.me](https://yance.me/)

[![Yance website preview](public/assets/images/social/og-card.png)](https://yance.me/)

Explore Home, Academics, Honors, Research, Works, Concerts, and Others. In Concerts, a looping poster rail lets you move through shows by date with touch, a mouse, or the arrow controls. Others has a wooden fish you can strike, with a session count and a mute control. The archive supports Simplified Chinese, Traditional Chinese, and English, with light and dark themes, keyboard navigation, and reduced-motion support.

### Technology

The site uses Vue 3, TypeScript, and Vite 8. The sitemap lists 21 localized content routes. The build prerenders 18 to static HTML and supplies three Concerts startup shells with readable no-JavaScript archives. Each locale also has a separate 404 page. GitHub Actions publishes the build to GitHub Pages.

### Run locally

Use Node.js `>=22.12.0` and npm `>=10.9.0`. Python tools use the pinned packages in [`scripts/requirements.txt`](scripts/requirements.txt).

```bash
npm ci
npm run dev
```

Run the repository checks with `npm run check`. See the [contribution guide](.github/CONTRIBUTING.md) for browser testing and other development details.

Run `npm run build` and `npm run preview` to inspect the production site locally. Browser tests use `npm run test:e2e`. Set `PLAYWRIGHT_USE_PREVIEW=1` to test the production build.

### Repository map

| Path | Contents |
| --- | --- |
| `src/components/`, `src/pages/` | Reusable Vue components and page views |
| `src/composables/`, `src/directives/`, `src/styles/`, `src/utils/` | Shared interaction logic, directives, styles, and utilities |
| `src/data/`, `src/data/locales/`, `src/i18n/` | Shared and localized page data, translations, and locale state |
| `html-src/` | Source HTML files used by the build |
| `public/` | GitHub Pages metadata, including `CNAME` and `robots.txt` |
| `public/assets/` | Site images, fonts, and other static resources |
| `scripts/` | Build, asset-generation, and audit tools |
| `config/` | Vite, TypeScript, lint, test, and Lighthouse configuration |
| `tests/` | Unit, browser, accessibility, and visual checks |

### Build, deployment, and media rights

`npm run build` creates the GitHub Pages artifact in `dist/`, including the generated `dist/sitemap.xml`. The Pages workflow deploys it to [yance.me](https://yance.me/); generated `dist/` files are not committed.

The repository has no general reuse license. Public visibility does not grant permission to reuse the site's photos, fonts, or third-party media. Read the [asset rights guide](docs/asset-rights.md) before using assets, and see the [contribution guide](.github/CONTRIBUTING.md) for project changes.

## 简体中文

[Read in English](#english)

这里记录我的学业和荣誉、已发表的研究，以及 FreshEye、AP 微观经济学笔记等作品。我也把看过的现场和每场演出的记忆整理在这里。

[访问 yance.me](https://yance.me/)

[![Yance 网站预览](public/assets/images/social/og-card.png)](https://yance.me/)

网站包含首页、学业、荣誉、研究、作品、演唱会和其他页面。演唱会的循环海报滑轨按日期浏览，支持鼠标拖动、触屏和方向按钮。「其他」的电子木鱼可敲击、计数和静音。网站支持简体中文、繁体中文和英文，并提供浅深主题、键盘导航和减动效。

### 技术栈

网站使用 Vue 3、TypeScript 和 Vite 8。站点地图收录 21 条三语内容路由，其中 18 条预渲染为静态 HTML，三条演唱会路由提供启动外壳和无 JavaScript 时可读的演出档案。每种语言另有独立的 404 页面。GitHub Actions 将构建产物发布到 GitHub Pages。

### 本地启动

本地使用 Node.js `>=22.12.0` 和 npm `>=10.9.0`。Python 工具依赖见 [`scripts/requirements.txt`](scripts/requirements.txt)。

```bash
npm ci
npm run dev
```

用 `npm run check` 运行仓库检查。先运行 `npm run build`，再用 `npm run preview` 预览生产版本。浏览器测试从 `npm run test:e2e` 启动，设置 `PLAYWRIGHT_USE_PREVIEW=1` 即可检验生产构建。更多说明见[贡献指南](.github/CONTRIBUTING.md)。

### 目录结构

| 路径 | 内容 |
| --- | --- |
| `src/components/`、`src/pages/` | 可复用 Vue 组件与页面视图 |
| `src/composables/`、`src/directives/`、`src/styles/`、`src/utils/` | 共享交互逻辑、指令、样式与工具 |
| `src/data/`、`src/data/locales/`、`src/i18n/` | 页面数据、多语言内容、界面翻译与语言状态 |
| `html-src/` | 构建使用的 HTML 源文件 |
| `public/` | GitHub Pages 部署元数据，包括 `CNAME` 和 `robots.txt` |
| `public/assets/` | 网站图片、字体与其他静态资源 |
| `scripts/` | 构建、资源生成与审计工具 |
| `config/` | Vite、TypeScript、lint、测试与 Lighthouse 配置 |
| `tests/` | 单元、浏览器、无障碍与视觉检查 |

### 构建、部署与资源权利

运行 `npm run build` 会在 `dist/` 生成 GitHub Pages 发布产物，其中包括构建生成的 `dist/sitemap.xml`。Pages 工作流将其部署到 [yance.me](https://yance.me/)；`dist/` 是构建产物，不提交到仓库。

仓库没有通用的素材复用许可。仓库公开可见不代表可以复用网站照片、字体或第三方媒体。使用素材前请阅读[资源权利说明](docs/asset-rights.md)；修改项目请参阅[贡献指南](.github/CONTRIBUTING.md)。
