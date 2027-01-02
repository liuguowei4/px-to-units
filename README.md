# ![px-to-units · 响应式 CSS 单位转换](./docs/banner.svg)

**简体中文** · [English](./README.en.md)

[![npm](https://img.shields.io/npm/v/px-to-units?color=3153f5&label=npm)](https://www.npmjs.com/package/px-to-units)
[![npm downloads](https://img.shields.io/npm/dm/px-to-units?color=087f75)](https://www.npmjs.com/package/px-to-units)
[![CI](https://github.com/liuguowei4/px-to-units/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/liuguowei4/px-to-units/actions/workflows/checks.yml)
[![VS Code](https://img.shields.io/badge/VS_Code-Marketplace-0878bc)](https://marketplace.visualstudio.com/items?itemName=liuguowei4.px-to-units-vscode)
[![License](https://img.shields.io/badge/license-ISC-53607a)](./LICENSE)

**按 CSS 属性和组件选择单位。** 一次把 `px` 转成 `vw`、`vh`、`rem` 或百分比。[命令行](#命令行)、[Node.js](#nodejs-api)、[PostCSS](#postcss-插件)、[Vite](#vite-插件) 和 [VS Code](#vs-code-扩展) 共用一份项目配置。

**[在线试算](https://liuguowei4.github.io/px-to-units/)** · [快速开始](#快速开始) · [自定义规则](#自定义规则) · [查看转换原因](#规则诊断) · [安装 VS Code 扩展](https://marketplace.visualstudio.com/items?itemName=liuguowei4.px-to-units-vscode)

以 375 × 800 设计稿和 16px 根字号为例，**v4.1 [增强混合预设](#增强混合预设)** 让宽高分别跟随视口，字号和行高一起缩放，边框保持原样。

```diff
 .card {
-    width: 75px;
-    height: 120px;
-    font-size: 16px;
-    line-height: 24px;
+    width: 20vw;
+    height: 15vh;
+    font-size: 1rem;
+    line-height: 1.5rem;
     border: 2px solid;
 }
```

## 快速开始

推荐 Node.js 22.12 或更高版本。使用 Node.js 20 时，至少需要 20.19。

在项目中安装 [npm 包 `px-to-units`](https://www.npmjs.com/package/px-to-units)，先用随包提供的 CSS 预览变化。预览不会写文件。

```sh
npm install -D px-to-units@4
npx px-to-units node_modules/px-to-units/example.css --width 375 --diff
```

使用 4.1 复现开头的例子，把[示例样式](./examples/card.css)保存为 `card.css`，然后运行下方命令。如果当前安装的是 4.0，可先[从源码运行](#从源码运行)。

```sh
npx px-to-units card.css --no-config --enhanced -w 375 --height 800 --trim-zeros --diff --explain
```

`--diff` 展示改动行，`--explain` 说明每个尺寸为什么转换或保留。去掉这两个预览参数，就会在原文件旁生成 `card.mixed.css`。

也可[打开在线转换器](https://liuguowei4.github.io/px-to-units/)，输入单个尺寸、粘贴 CSS 或拖入一个 CSS 文件，再复制或下载结果。4.1 网页版在「混合」下提供「增强混合」开关。网页只使用页面设置，代码在浏览器本地处理。需要批量转换或按组件自定义规则时，请使用命令行或构建插件。

### 从源码运行

在 [GitHub 仓库](https://github.com/liuguowei4/px-to-units) 根目录安装依赖并运行示例。

```sh
npm ci
node bin/cli.js examples/card.css --no-config --enhanced -w 375 --height 800 --trim-zeros --diff --explain
node bin/cli.js example.css --width 1920 --diff
node bin/cli.js example.css --width 1920
```

打开新生成的 `example.vw.css`，其中的 `96px` 已换成 `5.0000vw`，`1px` 边框保持原样。

要在另一个项目中试用开发中的功能，在目标项目根目录运行以下命令。将 `../px-to-units` 换成本仓库在你电脑上的实际路径。源码更新后需要重新安装。

```sh
npm install -D --install-links ../px-to-units
```

## 项目配置

在项目根目录初始化配置。先用 `--diff` 预览，再指定输出目录写入。

```sh
npx px-to-units init
npx px-to-units ./src --diff
npx px-to-units ./src -o ./dist
```

`init` 新建 `px-to-units.config.json`，默认按 375 × 812 设计稿开启经典混合预设，保留最多四位小数。用 `npx px-to-units init --enhanced` 可直接创建增强配置。初始 `rules` 为空，把 `mixed` 改成 `false` 即可切回单一单位。已有同名文件会受到保护。

若配置旁能找到 `node_modules/px-to-units/schema.json`，模板会自动加入 `$schema`，支持编辑器补全。也可用 `init -c mobile.json` 创建另一份配置，再用 `-c mobile.json` 选用它。

例如将精度改为两位，忽略第三方样式和压缩文件。

```json
{
  "width": 375,
  "height": 812,
  "base": 16,
  "precision": 2,
  "trimZeros": true,
  "mixed": true,
  "exclude": ["src/vendor/**", "**/*.min.css"]
}
```

只读取 JSON，不执行项目脚本。配置格式错误、未知字段或无效规则会给出带路径的错误。自动查找时只使用最近的一份 `px-to-units.config.json`。

| 入口 | 开始向上查找的位置 |
| --- | --- |
| 命令行、文件与目录 API | 输入文件所在目录或输入目录本身。批量任务对整批文件使用同一份配置 |
| `convert`、`preview`、`explain`、`createConverter` | 当前工作目录 |
| PostCSS | 输入文件 `from` 所在目录，未提供文件时用当前工作目录 |
| Vite | Vite 的 `root` |
| VS Code 0.3.0 及以上 | 本地文件所在目录，最多查到所属工作区文件夹 |

- 全局选项按显式参数、项目配置、工具默认值的顺序取值。同名数组和 `rules` 整体替换。命中某条规则后，该规则可以单独指定单位和换算参数。
- 命令行用 `--config <路径>` 指定文件，或用 `--no-config` 跳过配置。Node.js、PostCSS 和 Vite 接受 `config: 'mobile.json'` 或 `config: false`。显式相对路径以当前工作目录为基准，Vite 以 `root` 为基准。
- 配置中的 `exclude` 相对于配置文件所在目录。批量转换跳过匹配路径，单文件命令命中排除时会提示并停止。命令行 `--exclude` 可替换项目的排除列表，此时相对于输入目录。

### 混合单位

可以直接运行 `npx px-to-units card.css --mixed --width 375 --height 812 -p 2 --trim-zeros --diff`。使用上面的 JSON 时，只需 `npx px-to-units card.css --diff`。

```css
/* 输入 */
.card { width: 75px; height: 150px; font-size: 16px; border: 2px solid; box-shadow: 0 4px 12px #0001; }

/* 输出 */
.card { width: 20vw; height: 18.47vh; font-size: 1rem; border: 2px solid; box-shadow: 0 4px 12px #0001; }
```

| `mixed: true` 时的属性 | 处理方式 |
| --- | --- |
| `width`、`min-width`、`max-width`、`left`、`right`、`margin*`、`padding*` | 按设计稿宽度转 `vw` |
| `height`、`min-height`、`max-height`、`top`、`bottom` | 按设计稿高度转 `vh` |
| `font-size` | 按根字号转 `rem` |
| `border*`（含圆角）、`box-shadow`、`text-shadow` | 保留原值 |
| 其他属性 | 使用全局 `unit`，默认 `vw` |

预设按声明属性选择单位。例如 `padding: 8px 12px` 的两项都用 `vw`。如需临时让所有可转换的尺寸使用 `rem`，运行 `npx px-to-units card.css --no-mixed -u rem --diff`。这样会停用预设和自定义规则，仍遵守[忽略规则](#忽略规则)。

### 增强混合预设

从 4.1 起，可在项目配置中设置 `"mixed": "enhanced"`，也可在命令行使用 `--enhanced`。原来的 `--mixed` 和 `mixed: true` 继续使用经典预设。增强模式沿用上表的换算方式，另外处理以下情况。

| 场景 | 增强模式的处理方式 |
| --- | --- |
| `font` 简写、`line-height`、`letter-spacing`、`word-spacing` | 与 `font-size` 一样按根字号转成 `rem`。无单位的 `line-height: 1.5` 保持原样 |
| `inline-size`、`block-size` 及其 `min-`、`max-` 形式 | 假设为水平书写，分别转成 `vw`、`vh` |
| `translate` 属性和 `transform` 中的 `translate()`、`translate3d()`、`translateX/Y/Z()` | 水平位移转 `vw`，垂直位移转 `vh`，Z 轴保留 |
| `filter`、`backdrop-filter` 中的 `drop-shadow()` | 保留阴影的尺寸，其他滤镜继续按全局单位处理 |

下面使用 375 × 800 设计稿、16px 根字号并开启 `trimZeros`。

```diff
-.card { transform: translate3d(75px, 40px, 8px); }
+.card { transform: translate3d(20vw, 5vh, 8px); }
```

工具只解析 CSS 文本，能处理 `var()` 中写明的回退值，无法推断浏览器运行时变量会展开成几个尺寸。若项目采用竖排文字，或希望单独控制某个组件，可用自定义规则覆盖整个属性。比如 `"transform": "rem"` 会让该属性里的所有可转换尺寸都使用 `rem`，包括 Z 轴。

### 自定义规则

在配置里加入 `rules` 即可单独使用规则引擎。未开启 `mixed` 时，未命中规则的属性直接使用全局 `unit`。开启后，匹配顺序为自定义规则、混合预设、全局单位。忽略注释和属性、选择器筛选优先于换算规则。

**按属性设置**。精确属性优先，其余含 `*` 的模式按书写顺序匹配。设为 `false` 会保留原值并停止匹配。

```json
{
  "mixed": true,
  "rules": {
    "border*": false,
    "border-radius": "rem",
    "line-height": { "unit": "rem", "base": 20, "precision": 3 },
    "gap": "vmin"
  }
}
```

**按组件设置**。需要区分选择器时，将 `rules` 换成有序数组。第一条匹配的规则生效，建议将例外写在前面。

```json
{
  "mixed": true,
  "rules": [
    { "selector": ".logo", "property": "*", "unit": false },
    { "selector": [".dialog", ".dialog-*"], "property": ["width", "height"], "unit": "rem" },
    { "property": "width", "unit": "%", "percentBase": 375, "strictPercent": true }
  ]
}
```

`property` 必填，`selector` 可省略。两者都可写字符串或数组，`*` 匹配任意片段。匹配的是最近一层样式规则的选择器文本，分组中任意一项匹配就处理整条声明。规则可单独指定 `width`、`height`、`base`、`precision`、`trimZeros`、`keepSmall`、`minPx`、`maxPx`、`percentBase` 和 `strictPercent`。百分比与舍入仍遵守[转换保护](#转换保护)。

## VS Code 扩展

在 CSS、SCSS、Less 或 HTML、Vue 的样式块中，悬停查看转换结果，选中样式或将光标放在尺寸上，按 `Ctrl+Alt+U`（macOS 用 `⌘+⌥+U`）即可转换。支持多光标、右键选择单位和命令面板整文档转换。默认保留细线，不自动保存。详见[扩展使用说明](https://github.com/liuguowei4/px-to-units/blob/main/vscode/README.md)。

使用 VS Code 1.96 或更高版本，从 [Visual Studio Marketplace 安装 PX to Units](https://marketplace.visualstudio.com/items?itemName=liuguowei4.px-to-units-vscode)，或运行以下命令。无需另装 npm 包。

```sh
code --install-extension liuguowei4.px-to-units-vscode
```

从 0.3.0 起，悬停可查看实际单位、换算基准和命中的规则。使用增强模式请升级到 **0.4.0**，在项目配置中设置 `"mixed": "enhanced"`，或在 VS Code 设置中使用 `"pxToUnits.mixed": "enhanced"`。`true` 仍表示经典模式。

手动设置的 `pxToUnits.*` 选项优先于项目同名全局值。用 `pxToUnits.useProjectConfig` 关闭自动读取。「选择目标单位并转换…」只在本次操作停用预设和自定义规则。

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
code --install-extension ./vscode/px-to-units-vscode-0.4.0.vsix
```

## PostCSS 插件

从 v3.2.0 起，使用 PostCSS 8 的项目可以直接加载 `px-to-units/postcss`。

```sh
npm install -D postcss@8 px-to-units@4
```

在项目的 `postcss.config.cjs` 中加入插件。以下配置会将 `margin: 24px 1px` 转成 `margin: 1.50rem 1px`。

```js
module.exports = {
    plugins: {
        'px-to-units/postcss': { unit: 'rem', base: 16, precision: 2 }
    }
}
```

也可以在脚本中直接使用。

```js
import postcss from 'postcss'
import pxToUnits from 'px-to-units/postcss'

const result = await postcss([pxToUnits({ width: 375, precision: 2 })])
    .process('.card { width: 75px; }', { from: 'card.css' })
console.log(result.css) // .card { width: 20.00vw; }
```

插件接受与 [Node.js API](#nodejs-api) 相同的换算选项。它在 `OnceExit` 阶段直接修改 PostCSS 已解析的声明，保留上游插件的改动和源映射。默认通过 `result.warnings()` 报告[转换保护](#转换保护)触发的位置。提供 `onWarning` 后，提示只发送给回调。

同一份样式只需启用一个转换插件。已有项目配置时，调用 `pxToUnits()` 就能使用其中的混合规则和路径排除设置。需要单独设置 `include` 或正则筛选时，可使用下方的 Vite 插件。

## Vite 插件

从 v3.0.0 起，`px-to-units/vite` 支持 Vite 7 和 8。使用命令行或 Node.js API 时无需安装 Vite。

在 Vite 项目中安装或升级到 v4。

```sh
npm install -D px-to-units@4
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

只写 `pxToUnits()` 时，插件读取[项目配置](#项目配置)，开发服务器会监听配置变化。没有配置时按 `1920px` 设计稿宽度转为 `vw`，保留四位小数。独立换算为 `rem` 可用 `pxToUnits({ config: false, unit: 'rem', base: 16 })`。

| 配置 | 默认值 | 作用 |
| --- | --- | --- |
| `unit` | `'vw'` | 目标单位，见[换算规则](#换算规则) |
| `width` / `height` | `1920` / `1080` | 设计稿宽高，单位为 px |
| `base` | `16` | 1rem 对应的像素数 |
| `precision` | `4` | 小数位数，取 0 到 10 的整数 |
| `keepSmall` | `true` | 设为 `false` 时也尝试转换细线，零值保持原样 |
| `onWarning` | 每个模块提示一次 | 设置回调以逐个接收[转换提示](#转换保护)，替代默认提示 |
| `include` / `exclude` | 全部样式入口，跳过 `node_modules` | 支持 glob、正则或两者组成的数组，排除优先 |

Vite、PostCSS 和 Node.js API 还共享下方的[属性与选择器筛选选项](#忽略规则)以及[小数与百分比选项](#小数与百分比)。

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

每次提供一个文件或目录。路径相对于命令运行目录，含空格的路径请加引号。下表列出没有项目配置时的默认值。

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `-c, --config` | 自动查找 | 指定 JSON 配置文件 |
| `--no-config` | 关闭 | 忽略本次命令的项目配置 |
| `--mixed` / `--no-mixed` | 关闭 | 开启经典混合预设，或停用预设和自定义规则 |
| `--enhanced` | 关闭 | 开启增强混合预设，与 `--mixed`、`--no-mixed` 互斥 |
| `-u, --unit` | `vw` | 默认目标单位，混合时用于未匹配的属性 |
| `-w, --width` | `1920` | 设计稿宽度，单位为 px |
| `--height` | `1080` | 设计稿高度，单位为 px |
| `-b, --base` | `16` | 1rem 对应的根字号，单位为 px |
| `-p, --precision` | `4` | 保留的小数位数，可取 0 到 10 的整数 |
| `--keep-small` | 开启 | 保留绝对值不超过 1px 的尺寸 |
| `--no-keep-small` | 关闭 | 也尝试转换细线，不能与 `--keep-small` 同时使用 |
| `-o, --output` | 自动生成 | 单文件指定目标文件名，目录指定目标目录 |
| `--dry-run` | 关闭 | 预览文件路径、改动和警告数量，不写入文件 |
| `--diff` | 关闭 | 同时显示有变化的行，自动开启 `--dry-run` |
| `--explain` | 关闭 | 逐个解释换算或保留原因，只预览，可与 `--diff` 组合 |
| `--concurrency` | `4` | 目录读写的并发数，取 1 到 16 的整数 |
| `--watch` | 关闭 | 首次转换后持续处理新增或修改的 CSS |
| `--trim-zeros` / `--no-trim-zeros` | 关闭 | 舍入后去掉或保留小数末尾的零 |
| `--percent-base` | 与 `--width` 相同 | 单独指定百分比参考宽度，单位为 px |
| `--strict-percent` / `--no-strict-percent` | 关闭 | 开启或关闭百分比严格模式 |
| `--include-prop` / `--ignore-prop` | 无 | 只转换或排除匹配的属性，可重复 |
| `--ignore-selector` | 无 | 忽略匹配的选择器所在的整条规则，可重复 |
| `--custom-properties` / `--no-custom-properties` | 开启 | 转换或跳过 CSS 自定义属性定义 |
| `--min-px` / `--max-px` | `0` / 无上限 | 仅转换绝对值在指定范围内的尺寸，包含边界 |
| `--exclude` | 无 | 相对输入目录排除文件或子目录，支持 glob，可重复 |
| `-h, --help` | | 查看帮助 |
| `-v, --version` | | 查看版本 |

### 转换预览

先用 `--dry-run` 查看会生成哪些文件，再用 `--diff` 检查具体改动。满意后去掉预览参数即可写入。

```sh
npx px-to-units ./src -o ./dist -u rem -p 2 --dry-run
npx px-to-units ./src -o ./dist -u rem -p 2 --diff
npx px-to-units ./src -o ./dist -u rem -p 2
```

三个预览选项均可用于文件或目录，不会创建输出目录或临时文件。`--diff` 用 `-` 显示输入原文，用 `+` 显示按当前选项转换的结果。即使目标已存在，仍可预览并看到冲突提示。正式写入时会拒绝覆盖。

### 规则诊断

`--explain` 按源文件顺序列出声明值中的每个 `px` 尺寸，显示行列、原值、换算结果或保留原因。使用[开头的示例](./examples/card.css)运行快速开始命令时，能看到以下几行。

```text
  2:12 width  75px → 20vw · enhanced:width · 基准 375px
  3:13 height  120px → 15vh · enhanced:height · 基准 800px
  4:16 font-size  16px → 1rem · enhanced:font-size · 基准 16px
  5:18 line-height  24px → 1.5rem · enhanced:line-height · 基准 16px
  6:13 border  2px 保留 · 规则指定保留 · enhanced:border*
```

`enhanced:` 和 `mixed:` 分别标记增强和经典预设。`rules[0]` 表示自定义数组中的第一项。「全局单位」表示没有匹配的规则。看到「选择器已排除」等提示时，先检查[忽略规则](#忽略规则)。已排除的文件、注释中的文本、字符串、URL 和媒体查询条件不会出现在尺寸列表中。

### 文件监听

```sh
npx px-to-units card.css -u rem --trim-zeros --watch
npx px-to-units ./src -o ./dist -w 375 --exclude "vendor/**" --exclude "**/*.min.css" --watch
```

- 首次扫描后，每 500 毫秒检查一次输入文件信息。仅重新读取新增或有变化的 CSS。可以从空目录开始，编辑器用新文件替换旧文件时也会重新转换。
- 自动查找时，新增、修改或移除项目配置会触发重新转换。监听期间配置写错会提示错误并保留上次结果，修复后自动恢复。若单位变化导致默认输出路径改变，原文件仍保留。
- 监听只更新**本次进程创建且仍保持原样**的文件。启动前已存在的输出、手工改过的结果和符号链接都会受到保护。重启监听时建议指定新输出目录。解决冲突后，再保存一次源文件即可重试。
- 单个 CSS 解析失败时保留上次成功的输出，其他文件继续处理。删除源文件会保留已有输出。按 `Ctrl+C` 退出。不能与 `--dry-run`、`--diff` 或 `--explain` 共用。

### 输出路径和文件保护

- 单文件默认写到同目录的 `文件名.单位.css`。例如 `card.css` 转成 `card.rem.css`，百分比输出使用 `card.percent.css`。
- 目录默认写到同级的 `目录名.单位`。例如 `src/ui/card.css` 在默认配置下生成 `src.vw/ui/card.css`。指定 `-o dist` 则生成 `dist/ui/card.css`。
- 开启混合预设或设置了非空 `rules` 时，单文件默认生成 `card.mixed.css`，目录默认生成 `src.mixed/`。可用 `-o` 指定路径。
- 递归查找 `.css` 文件，扩展名不区分大小写。跳过 `.git`、`node_modules`、遍历中遇到的符号链接和本次输出目录。只写转换后的 CSS，不复制图片或改写资源路径。
- 单次批量转换会先检查同名冲突并解析所有输入，成功后才创建输出目录并写入。发现已有目标或 CSS 解析错误时，本批不会写入目标目录。如果写入过程中遇到磁盘空间不足等问题，已写入的文件会保留。
- 单次目录转换分批读写，最多缓存 4 MiB 的已转换结果，超出预算的部分会暂存到系统临时目录，在任务完成或报错时清理。输入、正在处理的批次和 CSS 解析本身仍需内存。目录里有多个大文件时，可用 `--concurrency 1` 减少同时读取的数据量。
- 单次转换出错时命令返回非零退出码。请更换输出路径或移走旧文件后再运行。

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

### 忽略规则

使用独立的 CSS 注释控制局部转换。指令会保留在原文中。

```css
.card {
    /* px-to-units-ignore-next */
    padding: 20px;
    width: 75px;
}

/* px-to-units-disable */
.logo { width: 120px; height: 60px; }
/* px-to-units-enable */
```

这里只换算 `75px`。`ignore-next` 会跳过同一层的下一条声明、样式规则或 at 规则，中间可以有普通注释。`disable` 和 `enable` 可嵌套，作用范围到同层配对的启用指令或当前块结尾。字符串和声明值内部的注释不会触发指令。使用构建插件时，请确保上游工具仍保留这些注释。

```js
const { convert } = require('px-to-units')
const css = convert('.card{padding:24px;border:2px solid}.logo{width:32px}', {
    unit: 'rem',
    trimZeros: true,
    ignoreProperties: ['border*', 'box-shadow'],
    ignoreSelectors: ['.logo', '.vendor-*'],
    convertCustomProperties: false,
    minPx: 2,
    maxPx: 640
})
// .card{padding:1.5rem;border:2px solid}.logo{width:32px}
```

- `includeProperties`、`ignoreProperties` 和 `ignoreSelectors` 接受一个字符串或字符串数组，按完整名称匹配，`*` 表示任意片段。普通属性名不区分大小写，自定义属性名和选择器区分大小写。排除优先。省略 `includeProperties` 表示不限属性，空数组表示不转换任何属性。
- 分组选择器只要有一项匹配，就跳过整组及其嵌套规则。`convertCustomProperties: false` 跳过 `--gap: 16px` 这样的定义，其他属性中 `var(--gap, 16px)` 的回退值仍可转换。
- `minPx` 和 `maxPx` 按绝对值筛选，仍遵循 `keepSmall`。例如要转换 0.5px 至 10px，可设置 `minPx: 0.5, maxPx: 10, keepSmall: false`。主动忽略的值不计数、不发出警告。
- `convertDirectory` 与目录形式的 `previewFiles` 支持 `exclude: ['vendor/**', '**/*.min.css']`。路径相对于输入目录，单文件不能传此选项。命令行的通配模式请加引号。

### 小数与百分比

`trimZeros: true` 或 `--trim-zeros` 会先按 `precision` 舍入，再将 `1.5000rem` 简化为 `1.5rem`、`10.0000vw` 简化为 `10vw`。整数末尾的零和非零值舍入保护仍然保留。

```sh
npx px-to-units card.css -u "%" --percent-base 375 --strict-percent --trim-zeros --diff
```

```diff
-.card { width: 75px; height: 75px; transform: translateX(75px); }
+.card { width: 20%; height: 75px; transform: translateX(75px); }
```

`percentBase` 只影响百分比，默认沿用 `width`。请填写实际参考容器的宽度。上例的高度与平移量可能分别依赖容器高度和元素自身的尺寸，因此严格模式会保留它们并提示位置。

`strictPercent: true` 以水平书写模式为前提，仅换算 `width`、`min-width`、`max-width`、`left`、`right`、`margin`、`padding` 和内外边距的物理方向长写。原有的函数限制继续生效。工具无法读取页面布局，嵌套容器的实际宽度仍需自行确认。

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

`loadConfig()` 可查看当前生效的配置文件绝对路径和文件中的选项。`cwd` 指定查找起点，`config` 指定相对于该起点的文件路径。未找到默认配置或传入 `config: false` 时返回 `undefined`。

```js
const { loadConfig } = require('px-to-units')
const project = loadConfig({ cwd: './src' })
console.log(project?.filename, project?.options)
```

只用代码中的选项时传入 `config: false`。要沿用项目的宽高等参数，同时强制单一单位，可传入 `{ mixed: false, rules: {}, unit: 'rem' }`。

### 在代码中预览

使用 `preview` 查看每处改动和全部警告。`count` 只统计实际换算的尺寸，`changes` 中的行列号指向原文，从 1 开始。

```js
import { preview, previewFiles } from 'px-to-units'

const result = preview('a{width:24px}', { unit: 'rem', precision: 2 })
console.log(result.css)        // a{width:1.50rem}
console.log(result.changes[0]) // { property: 'width', before: '24px', after: '1.50rem', line: 1, column: 9 }
console.log(result.warnings)   // []

for await (const file of previewFiles({ path: 'src', output: 'dist', unit: 'rem', concurrency: 2 })) {
    console.log(file.input, file.target, file.count, file.warningCount, file.exists)
}
```

`previewFiles` 接受单个文件或目录，逐个返回原文 `source`、转换结果 `css`、路径和统计信息。`exists` 表示检查时目标已经存在。与 `convertDirectory` 一样，可用 `concurrency` 控制目录读写并发数，默认值为 4。

`preview` 命中规则的改动还会包含实际 `unit` 和匹配来源 `rule`。例如 `mixed:width` 表示内置宽度规则，`margin*` 表示属性映射，`rules[0]` 表示规则数组中的第一项。

### 逐个解释尺寸

`explain(css, options)` 在 `preview` 的结果上增加 `decisions` 数组。每个尺寸都包含原始行列、属性、转换前后的文本和原因。匹配到规则时有 `rule`，能确定换算基准时还有 `unit` 和 `reference`。保留原值的尺寸，其 `before` 与 `after` 相同。

```js
import { explain } from 'px-to-units'

const report = explain('a{line-height:24px;border:2px solid}', {
    config: false,
    mixed: 'enhanced',
    trimZeros: true
})
for (const { property, before, after, reason } of report.decisions) {
    console.log(property, before, after, reason)
}
// line-height 24px 1.5rem CONVERTED
// border 2px 2px RULE_DISABLED
```

| `reason` | 含义 |
| --- | --- |
| `CONVERTED` | 已换算 |
| `ZERO`、`KEEP_SMALL` | 零值或受细线保护 |
| `BELOW_MIN`、`ABOVE_MAX` | 绝对值小于下限或超过上限 |
| `RULE_DISABLED` | 预设或自定义规则明确保留 |
| `IGNORE_NEXT`、`DISABLED` | 忽略下一项或整段禁用 |
| `IGNORED_SELECTOR`、`IGNORED_PROPERTY` | 选择器或属性被排除 |
| `NOT_INCLUDED` | 不在 `includeProperties` 范围内 |
| `CUSTOM_PROPERTY` | 已关闭自定义属性定义转换 |
| `UNSUPPORTED_PERCENTAGE`、`ROUNDED_TO_ZERO` | 百分比或舍入保护触发，同时产生警告 |

文件预览时传入 `explain: true`，每个文件都会附带自己的 `decisions`。常规预览不收集这些详情。

```js
import { previewFiles } from 'px-to-units'

for await (const file of previewFiles({ path: 'src', explain: true })) {
    console.log(file.input)
    console.table(file.decisions)
}
```

### 配置缓存与复用

`convert`、`preview`、`explain` 等入口自动查找最近的配置，并检查文件是否变化。进程内最多缓存 64 份通过校验的配置。配置有误时会报告错误，修正后下次调用即可生效。`config: false` 会完全跳过查找。

处理大量 CSS 字符串且希望整批使用固定配置时，使用 `createConverter(options)`。它只在创建时读取配置并编译规则。之后的 `convert`、`preview` 和 `explain` 调用都复用这份配置，互不共享诊断结果。需要应用修改后的配置时，请创建新实例。

```js
import { createConverter } from 'px-to-units'

const converter = createConverter({ config: false, mixed: 'enhanced', width: 375, trimZeros: true })
const styles = ['a{width:75px}', 'b{line-height:24px}']
console.log(styles.map(converter.convert)) // ['a{width:20vw}', 'b{line-height:1.5rem}']
console.log(converter.explain(styles[1]).decisions[0].rule) // enhanced:line-height
```

### TypeScript 和转换提示

包内提供 `Unit`、`ConvertOptions`、`FileOptions`、`DirectoryOptions` 和 `ConversionWarning` 类型。项目配置和规则可用 `ProjectConfig`、`ConversionRules`、`ConversionRule` 和 `RuleAction`。预览结果使用 `ConversionPreview`、`ConversionChange` 和 `FilePreview`。

4.1 新增 `Converter`、`ConversionExplanation`、`ConversionDecision` 和 `DecisionReason`。

所有 Node.js 方法均可通过 `onWarning` 逐个接收提示，省略回调时保持静默。行列号从 1 开始，文件转换时还提供 `file`。按设置跳过的细线和零值不会产生提示。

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

- 从 v4.0 升级到 v4.1，无需修改已有配置。原有 `mixed: true` 保持经典行为。团队启用 `"mixed": "enhanced"` 前，请先将项目依赖升级至 4.1，VS Code 扩展升级至 0.4.0。经典和增强预设使用相同的输出后缀，比较结果时可分别指定 `-o` 或使用 `--diff`。
- 从 v3.3 升级到 v4，未发现项目配置且未启用规则或混合预设时，仍使用原来的单单位转换与文件命名。v4 默认向上查找项目配置，共享父目录的项目可用 `--no-config` 或 `config: false` 明确隔离。启用规则后，原来依赖 `.vw.css` 等文件名的脚本可通过 `-o` 固定输出路径。
- 从 v2 升级到 v3 时，原有 CLI 命令和 Node.js API 用法保持不变。使用 Vite 插件时请从 `px-to-units/vite` 导入。
- 从旧包名 `replace-px` 或 `px-convert-vw` 迁移到 `px-to-units` 时，请将代码中的导入改为 `require('px-to-units')`。
- 安装 `px-to-units` 后，原有脚本仍可使用命令行别名 `px-convert-vw`，源码仓库中仍可使用 `require('./')`。
- 如果你曾通过 HTTPS 克隆旧仓库，可运行 `git remote set-url origin https://github.com/liuguowei4/px-to-units.git` 更新远程地址。
- 无参数的 `npm run dev` 和 `node index.js` 继续读取仓库 `package.json` 的 `config`。带参数时按命令行选项执行，例如 `npm run dev -- src -u rem -o dist`。
- 旧 API 的 `replace`、`divisor` 仍然可用。新代码建议搭配 `unit` 使用 `width`、`height` 或 `base`。

## 测试与性能对比

在源码仓库运行 `npm test` 可执行转换、预览、文件保护、命令行、网页、PostCSS 和 Vite 集成测试。运行 `npm run typecheck` 可验证 CommonJS 和 ESM 的类型声明。

运行 `npm run benchmark` 可测试批量转换耗时和进程峰值内存。也可传入另一份已安装依赖的源码入口，例如 `npm run benchmark -- ../px-to-units-3.1.0/index.js`。脚本使用 320 个 CSS 文件，其中一半含有 px，分别启动独立进程转换，逐个验证输出并清理样本。结果会随设备、文件大小和样式内容变化。

## 开发网页版

运行 `npm ci` 和 `npm run build:web`，然后用静态 HTTP 服务预览 `dist/`。例如，在仓库根目录运行 `python -m http.server 4173 --bind 127.0.0.1 --directory dist` 后打开 `http://127.0.0.1:4173/`。

站点源码位于 `web/`。推送到 `main` 后，[部署工作流](.github/workflows/pages.yml) 会先运行测试，再构建并将静态文件发布到 GitHub Pages。

## 许可证

[ISC](./LICENSE)
