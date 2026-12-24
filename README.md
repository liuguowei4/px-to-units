# px-to-units

将 CSS 中的 `px` 转成 `vw`、`vh`、`rem` 等单位。可在线试算、用命令行批量处理文件、在 [VS Code](#vs-code-扩展) 中直接编辑，或接入 [Vite 插件](#vite-插件) 随项目自动转换。

**[打开在线转换器](https://liuguowei4.github.io/px-to-units/)** · 无需安装，可输入单个尺寸、粘贴 CSS 或拖入一个 CSS 文件，实时查看、复制和下载结果。代码仅在浏览器本地处理。

网页版复用命令行的换算规则，提供六种常用目标单位。默认保留绝对值不超过 `1px` 的细线，关闭「保留细线」后也会尝试转换这些尺寸。需要批量处理目录时请使用下方命令行工具。

## 快速开始

推荐 Node.js 22.12 或更高版本。使用 Node.js 20 时，至少需要 20.19。

在项目中安装 [npm 包 `px-to-units`](https://www.npmjs.com/package/px-to-units) 并查看命令行帮助。

```sh
npm install -D px-to-units
npx px-to-units --help
```

### 从源码运行

在 [GitHub 仓库](https://github.com/liuguowei4/px-to-units) 根目录安装依赖并运行示例。

```sh
npm ci
node bin/cli.js example.css --width 1920
```

打开新生成的 `example.vw.css`，其中的 `96px` 已换成 `5.0000vw`，`1px` 边框保持原样。

要在另一个项目中试用开发中的功能，在目标项目根目录运行以下命令。将 `../px-to-units` 换成本仓库在你电脑上的实际路径。源码更新后需要重新安装。

```sh
npm install -D --install-links ../px-to-units
```

## VS Code 扩展

在 CSS、SCSS、Less 或 HTML、Vue 的样式块中，悬停查看转换结果，选中样式或将光标放在尺寸上，按 `Ctrl+Alt+U`（macOS 用 `⌘+⌥+U`）即可转换。支持多光标、右键选择单位和命令面板整文档转换。默认保留细线，不自动保存。详见[扩展使用说明](https://github.com/liuguowei4/px-to-units/blob/main/vscode/README.md)。

使用 VS Code 1.96 或更高版本，从 [Visual Studio Marketplace 安装 PX to Units](https://marketplace.visualstudio.com/items?itemName=liuguowei4.px-to-units-vscode)，或运行以下命令。无需另装 npm 包。

```sh
code --install-extension liuguowei4.px-to-units-vscode
```

若已手动安装旧扩展 `liuguowei4.px-to-units`，请先将其卸载，避免命令冲突。已有的 `pxToUnits.*` 设置可继续使用。

如需离线安装，在 [GitHub Releases](https://github.com/liuguowei4/px-to-units/releases) 下载文件名以 `px-to-units-vscode-` 开头的 VSIX，在扩展视图的「…」菜单中选择「从 VSIX 安装」。

如需自行构建，使用 Node.js 22.12 或更高版本，在仓库根目录执行以下命令。

```sh
npm ci
npm ci --prefix vscode
npm test
npm run typecheck
npm --prefix vscode test
npm run pack:vscode
code --install-extension ./vscode/px-to-units-vscode-0.1.1.vsix
```

## Vite 插件

从 v3.0.0 起，`px-to-units/vite` 支持 Vite 7 和 8。使用命令行或 Node.js API 时无需安装 Vite。

在 Vite 项目中安装或升级到 v3。

```sh
npm install -D px-to-units@3
```

将 `pxToUnits()` 加入已有的 `vite.config.ts` 或 `vite.config.js`。

```ts
import { defineConfig } from 'vite'
import pxToUnits from 'px-to-units/vite'

export default defineConfig({
    plugins: [
        pxToUnits({
            unit: 'vw',
            width: 375,
            precision: 2,
            include: 'src/**',
            exclude: '**/vendor/**'
        })
    ]
})
```

启动开发服务器或执行生产构建，插件会自动处理引入的样式，源文件保持原样。例如在 `src/card.css` 中写入以下规则。

```css
/* 输入 */
.card { width: 75px; border: 1px solid; }

/* 转换后，压缩前 */
.card { width: 20.00vw; border: 1px solid; }
```

只写 `pxToUnits()` 时，默认按 `1920px` 设计稿宽度转为 `vw`，保留四位小数。换算为 `rem` 可用 `pxToUnits({ unit: 'rem', base: 16 })`。

| 配置 | 默认值 | 作用 |
| --- | --- | --- |
| `unit` | `'vw'` | 目标单位，见[换算规则](#换算规则) |
| `width` / `height` | `1920` / `1080` | 设计稿宽高，单位为 px |
| `base` | `16` | 1rem 对应的像素数 |
| `precision` | `4` | 小数位数，取 0 到 10 的整数 |
| `keepSmall` | `true` | 设为 `false` 时也尝试转换细线，零值保持原样 |
| `onWarning` | 每个模块提示一次 | 设置回调以逐个接收[转换提示](#转换保护)，替代默认提示 |
| `include` / `exclude` | 全部样式入口，跳过 `node_modules` | 支持 glob、正则或两者组成的数组，排除优先 |

### 样式处理范围

- 支持普通 CSS、CSS Modules、`?inline` 和 Vue 组件样式。SCSS、Less 等先由 Vite 和项目中安装的预处理器编译为 CSS，再进行换算。已有的 PostCSS 配置仍然生效。
- 路径过滤会去掉查询参数，相对 glob 以 Vite 的 `root` 为基准。Vue 的内联样式按 `.vue` 文件路径匹配。直接导入的 `node_modules` 样式和 `?raw` 原文请求会跳过。
- Vite 会先合并 CSS 的 `@import`，合并的内容跟随入口一起转换。若想保留第三方样式的 px，请在 JS 或 TS 中单独导入该样式，并用 `exclude` 排除其入口。

## 命令行

```sh
# 按 375px 宽的设计稿转换单个文件，生成 style.vw.css
npx px-to-units style.css --width 375

# 按 900px 高的设计稿换算，生成 dist/card.css
npx px-to-units card.css --unit vh --height 900 --output dist/card.css

# 整个目录转 rem，保留三位小数
npx px-to-units ./src --unit rem --base 16 --precision 3 --output ./dist

# 连同 1px 和 0.5px 一起转为 rem
npx px-to-units style.css --unit rem --no-keep-small
```

每次提供一个文件或目录，选择一种目标单位。路径相对于命令运行目录，含空格的路径请加引号。

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `-u, --unit` | `vw` | 目标单位 |
| `-w, --width` | `1920` | 设计稿宽度，单位为 px |
| `--height` | `1080` | 设计稿高度，单位为 px |
| `-b, --base` | `16` | 1rem 对应的根字号，单位为 px |
| `-p, --precision` | `4` | 保留的小数位数，可取 0 到 10 的整数 |
| `--keep-small` | 开启 | 保留绝对值不超过 1px 的尺寸 |
| `--no-keep-small` | 关闭 | 也尝试转换细线，不能与 `--keep-small` 同时使用 |
| `-o, --output` | 自动生成 | 单文件指定目标文件名，目录指定目标目录 |
| `-h, --help` | | 查看帮助 |
| `-v, --version` | | 查看版本 |

### 输出路径和文件保护

- 单文件默认写到同目录的 `文件名.单位.css`。例如 `card.css` 转成 `card.rem.css`，百分比输出使用 `card.percent.css`。
- 目录默认写到同级的 `目录名.单位`。例如 `src/ui/card.css` 在默认配置下生成 `src.vw/ui/card.css`。指定 `-o dist` 则生成 `dist/ui/card.css`。
- 递归查找 `.css` 文件，扩展名不区分大小写。跳过 `.git`、`node_modules`、遍历中遇到的符号链接和本次输出目录。只写转换后的 CSS，不复制图片或改写资源路径。
- 输出目录会自动创建。批量写入前会检查同名冲突并解析所有输入。如果遇到已有目标文件或 CSS 解析错误，本批不会开始写入。
- 出错时命令返回非零退出码。请更换输出路径或移走旧文件后再运行。

## 换算规则

| 目标单位 | 换算公式 | 默认配置下的示例 |
| --- | --- | --- |
| `vw`、`%` | px ÷ 宽度 × 100 | `192px` → `10.0000vw` 或 `10.0000%` |
| `vh` | px ÷ 高度 × 100 | `108px` → `10.0000vh` |
| `vmin` | px ÷ 短边 × 100 | `108px` → `10.0000vmin` |
| `vmax` | px ÷ 长边 × 100 | `192px` → `10.0000vmax` |
| `rem` | px ÷ 根字号 | `24px` → `1.5000rem` |

也支持 `vi`、`vb` 和带 `s`、`l`、`d` 前缀的视口单位，例如 `dvh`。按水平书写模式，`vi` 用宽度，`vb` 用高度。百分比以给定宽度为基准，实际显示效果取决于 CSS 属性和容器尺寸。

命令行和 Node.js API 接受 UTF-8 编码的纯 CSS。工具只转换声明值中的尺寸，包括 CSS 变量、`calc()` 和 `var()` 的回退值。默认保留绝对值不超过 `1px` 的尺寸。选择器、字符串、注释、URL 和媒体查询条件不变。

```css
/* 输入 */
.icon-16px {
    width: calc(100% - 192px);
    margin: -12.5px 0.5px;
    border: 1px solid #ccc;
    background: url("logo-32px.png") 96px 0;
}

/* 默认输出 */
.icon-16px {
    width: calc(100% - 10.0000vw);
    margin: -0.6510vw 0.5px;
    border: 1px solid #ccc;
    background: url("logo-32px.png") 5.0000vw 0;
}
```

### 转换保护

从 v3.1.0 起，以下两种情况会保留原始尺寸，并从已转换数量中排除。VS Code 扩展从 0.1.1 起采用同样的规则。

- **百分比换算**仅处理可识别的布局属性，包括宽高及其上下限、内外边距、定位偏移、间隙、圆角、网格轨道、背景尺寸和位置、二维平移等。允许这些上下文中的 `calc()`、`min()`、`max()`、`clamp()` 和 `var()` 回退值等。边框线宽、阴影、字号、行高、自定义属性定义及未识别的函数保留原值。即使 CSS 允许百分比，实际参照尺寸也可能与设计稿宽度不同。
- **舍入保护**适用于全部目标单位。默认宽度下，`8px` 保留零位小数时会变成 `0vw`，因此工具保留 `8px`。把精度调到两位即可得到 `0.42vw`。关闭细线保护仍会保留零值和会舍入为零的尺寸。

命令行将前 10 条提示和省略数量写入标准错误流，附带文件路径与行列号。提示不影响成功退出。网页会汇总保留原因，VS Code 可悬停查看详情。

## Node.js API

```js
const { convert, convertFile, convertDirectory } = require('px-to-units')

const css = convert('.card { width: 75px; }', { width: 375 })
console.log(css) // .card { width: 20.0000vw; }

async function build() {
    const file = await convertFile({ path: 'card.css', unit: 'rem', base: 16 })
    const files = await convertDirectory({ path: 'src', output: 'dist', unit: 'vh', height: 900 })
    console.log(file, files)
}

build().catch(console.error)
```

`convert` 同步返回 CSS 字符串。`convertFile` 返回输出路径，`convertDirectory` 返回输出文件的绝对路径数组，两个文件方法均为异步函数。

### TypeScript 和转换提示

包内提供 `Unit`、`ConvertOptions`、`FileOptions` 和 `ConversionWarning` 类型。三个 Node.js 方法均可通过 `onWarning` 逐个接收提示，省略回调时保持静默。行列号从 1 开始，文件转换时还提供 `file`。按设置跳过的细线和零值不会产生提示。

```ts
import { convert, type ConvertOptions } from 'px-to-units'

const options: ConvertOptions = {
    unit: '%',
    width: 375,
    precision: 2,
    onWarning({ code, line, column, message }) {
        console.warn(code, line, column, message)
    }
}

convert('.card { width: 75px; border: 2px solid; }', options)
// .card { width: 20.00%; border: 2px solid; }
```

`UNSUPPORTED_PERCENTAGE` 表示该位置不在百分比换算范围内，`ROUNDED_TO_ZERO` 表示转换会导致非零值归零。

## 升级与兼容

- 从 v2 升级到 v3 时，原有 CLI 命令和 Node.js API 用法保持不变。使用 Vite 插件时请从 `px-to-units/vite` 导入。
- 从旧包名 `replace-px` 或 `px-convert-vw` 迁移到 `px-to-units` 时，请将代码中的导入改为 `require('px-to-units')`。
- 安装 `px-to-units` 后，原有脚本仍可使用命令行别名 `px-convert-vw`，源码仓库中仍可使用 `require('./')`。
- 如果你曾通过 HTTPS 克隆旧仓库，可运行 `git remote set-url origin https://github.com/liuguowei4/px-to-units.git` 更新远程地址。
- 无参数的 `npm run dev` 和 `node index.js` 继续读取仓库 `package.json` 的 `config`。带参数时按命令行选项执行，例如 `npm run dev -- src -u rem -o dist`。
- 旧 API 的 `replace`、`divisor` 仍然可用。新代码建议搭配 `unit` 使用 `width`、`height` 或 `base`。
- 在源码仓库运行 `npm test` 可执行转换、文件保护、命令行、网页和 Vite 开发与构建测试。运行 `npm run typecheck` 可验证 CommonJS 和 ESM 的类型声明。

## 开发网页版

运行 `npm ci` 和 `npm run build:web`，然后用静态 HTTP 服务预览 `dist/`。例如，在仓库根目录运行 `python -m http.server 4173 --bind 127.0.0.1 --directory dist` 后打开 `http://127.0.0.1:4173/`。

站点源码位于 `web/`。推送到 `main` 后，[部署工作流](.github/workflows/pages.yml) 会先运行测试，再构建并将静态文件发布到 GitHub Pages。
