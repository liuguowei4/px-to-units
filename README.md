# px-to-units

将单个 CSS 文件或整个目录中的 `px` 转成 `vw`、`vh`、`rem` 等单位。默认保留原文件，遇到同名输出会停止。

**[打开在线转换器](https://liuguowei4.github.io/px-to-units/)** · 无需安装，可输入单个尺寸、粘贴 CSS 或拖入一个 CSS 文件，实时查看、复制和下载结果。代码仅在浏览器本地处理。

网页版复用命令行的换算规则，提供六种常用目标单位。默认保留绝对值不超过 `1px` 的细线，关闭「保留细线」后会转换所有非零尺寸。需要批量处理目录时请使用下方命令行工具。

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

要在另一个项目中试用本地源码，可以在本仓库运行 `npm pack`，将生成的 `px-to-units-2.0.0.tgz` 复制到目标项目，在目标项目中运行以下命令。

```sh
npm install -D ./px-to-units-2.0.0.tgz
npx px-to-units --help
```

## 命令行

```sh
# 按 375px 宽的设计稿转换单个文件，生成 style.vw.css
npx px-to-units style.css --width 375

# 按 900px 高的设计稿换算，生成 dist/card.css
npx px-to-units card.css --unit vh --height 900 --output dist/card.css

# 整个目录转 rem，保留三位小数
npx px-to-units ./src --unit rem --base 16 --precision 3 --output ./dist
```

每次提供一个文件或目录，选择一种目标单位。路径相对于命令运行目录，含空格的路径请加引号。

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `-u, --unit` | `vw` | 目标单位 |
| `-w, --width` | `1920` | 设计稿宽度，单位为 px |
| `--height` | `1080` | 设计稿高度，单位为 px |
| `-b, --base` | `16` | 1rem 对应的根字号，单位为 px |
| `-p, --precision` | `4` | 保留的小数位数，可取 0 到 10 的整数 |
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

输入应为 UTF-8 编码的纯 CSS。工具只转换声明值中的尺寸，包括 CSS 变量、`calc()` 和 `var()` 的回退值。绝对值不超过 `1px` 的尺寸保持原样。选择器、字符串、注释、URL 和媒体查询条件不变。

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

## 升级与兼容

- v1.1 的包名为 `replace-px`，GitHub v2.0.0 发布的安装包使用 `px-convert-vw`。切换到 npm 包 `px-to-units@2.0.0` 时，请将代码中的导入改为 `require('px-to-units')`。
- 安装 `px-to-units` 后，原有脚本仍可使用命令行别名 `px-convert-vw`，源码仓库中仍可使用 `require('./')`。
- 如果你曾通过 HTTPS 克隆旧仓库，可运行 `git remote set-url origin https://github.com/liuguowei4/px-to-units.git` 更新远程地址。
- 无参数的 `npm run dev` 和 `node index.js` 继续读取仓库 `package.json` 的 `config`。带参数时按命令行选项执行，例如 `npm run dev -- src -u rem -o dist`。
- 旧 API 的 `replace`、`divisor` 仍然可用。新代码建议搭配 `unit` 使用 `width`、`height` 或 `base`。
- 在源码仓库运行 `npm test` 可执行转换、文件保护和命令行测试。

## 开发网页版

运行 `npm ci` 和 `npm run build:web`，然后用静态 HTTP 服务预览 `dist/`。例如，在仓库根目录运行 `python -m http.server 4173 --bind 127.0.0.1 --directory dist` 后打开 `http://127.0.0.1:4173/`。

站点源码位于 `web/`。推送到 `main` 后，[部署工作流](.github/workflows/pages.yml) 会先运行测试，再构建并将静态文件发布到 GitHub Pages。
