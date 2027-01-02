# PX to Units

在 VS Code 里将样式中的 `px` 转成 `vw`、`vh`、`rem`、`vmin`、`vmax` 或 `%`。转换在本地完成，不会上传代码或自动保存文件。

如果之前手动安装过 `px-to-units-0.1.0.vsix`，请先卸载旧扩展 `liuguowei4.px-to-units`，避免两份扩展注册相同的命令。原有的 `pxToUnits.*` 设置可以继续使用。

## 试一试

打开 CSS 文件，粘贴下面的样式。把鼠标悬停在 `192px` 上，可以看到 `10.0000vw` 的预览。

```css
.card {
    width: 192px;
    padding: 24px 48px;
    border: 1px solid;
}
```

- **快速转换**　选中一段样式，或将光标放在一个尺寸上。Windows 和 Linux 按 `Ctrl+Alt+U`，macOS 按 `⌘+⌥+U`。也可以右键选择「转换选区或光标处的 px」。
- **临时换单位**　右键选择「选择目标单位并转换…」。列表会预览首个尺寸在各单位下的结果。例如选择 `rem` 后，`24px` 会变成 `1.5000rem`，默认单位保持不变。按 Esc 取消。
- **整份文档**　在命令面板中执行「PX to Units » 转换文档中的所有 px」。这会处理当前文档的所有可转换尺寸，一次撤销即可恢复。

支持多光标和多选区。有非空选区时，只改完整选中的尺寸。无选区时，光标可以放在尺寸内或紧跟 `px`。转换不会扩展到未选中的整行。

## 与项目共享配置

从 0.3.0 起，扩展可以和 px-to-units 4.x 的命令行、Vite、PostCSS 共用 `px-to-units.config.json`。在本地工作区打开样式文件时，扩展会从文件所在目录向上查找到当前工作区文件夹，读取最近的一份配置。保存配置后，下一次悬停或转换就会使用新规则。扩展只读取 JSON，不执行项目脚本。

```json
{
    "width": 375,
    "height": 812,
    "mixed": true,
    "precision": 2,
    "trimZeros": true,
    "exclude": ["vendor/**"],
    "rules": {
        "font-size": { "unit": "rem", "base": 16 },
        "border*": false
    }
}
```

使用上面的配置，选中整条规则并快捷转换即可得到以下结果。

```diff
-.card { width: 75px; height: 150px; font-size: 24px; border: 2px solid; }
+.card { width: 20vw; height: 18.47vh; font-size: 1.5rem; border: 2px solid; }
```

- 设为 `"mixed": true` 启用经典混合。宽度、左右定位和内外边距转成 `vw`，高度和上下定位转成 `vh`，字号转成 `rem`，边框和阴影保留原值。未命中的属性沿用 `unit`。设为 `false` 关闭预设。
- `rules` 优先于内置预设，关闭预设后仍然生效。按属性名映射时，精确属性优先于通配模式，`false` 表示保留。还可以使用有序数组，例如 `"rules": [{ "selector": ".card", "property": "width", "unit": "rem" }]`，按第一条命中规则处理。悬停时可以查看实际换算基准和命中的规则。
- 「选择目标单位并转换…」临时停用 `mixed` 和整份 `rules`，包括设为 `false` 的规则。文件排除、忽略注释和属性筛选仍然生效。下次快捷转换继续按项目配置处理。
- 手动设置的 VS Code 选项优先于项目中的同名全局值，未手动设置的项沿用项目配置。设置 `pxToUnits.useProjectConfig` 为 `false` 可关闭项目配置读取。未加入工作区的文件、未保存的新文档和非本地文档只使用 VS Code 设置。

## 增强混合

从扩展 0.4.0 起，可以在项目配置中设置 `"mixed": "enhanced"`，与 px-to-units 4.1 及以上版本共用。也可以只在 VS Code 的 `settings.json` 中设置 `"pxToUnits.mixed": "enhanced"`。原有的 `true` 和 `false` 继续生效。

增强混合保留经典规则，并额外处理以下尺寸。

- `font`、`line-height`、`letter-spacing` 和 `word-spacing` 中的 px 转成 `rem`，无单位行高保持原样。
- `inline-size` 及其上下限用 `vw`，`block-size` 及其上下限用 `vh`。
- 平移的 X 分量按设计稿宽度换算，Y 分量按高度换算。Z 分量和 `drop-shadow()` 内的尺寸保留原值。

例如，设计稿为 400 × 800，根字号为 20px，开启去尾零后，悬停在下面的 `16px` 上会看到 `2vh`、换算基准 `800px` 和规则 `enhanced:translateY`。

```diff
-.card { line-height: 30px; transform: translate3d(8px, 16px, 4px); }
+.card { line-height: 1.5rem; transform: translate3d(2vw, 2vh, 4px); }
```

## 哪些尺寸会保留

目标单位为 `%` 时，扩展只换算宽高、间距、定位等可识别的布局尺寸。例如，`width: 192px` 在默认设计稿宽度下会变为 `width: 10.0000%`。边框线宽、阴影、字号、行高和自定义属性等保留原值。百分比按设计稿宽度换算，实际显示效果取决于属性和容器。

如果换算后的非零尺寸按当前精度会舍入为零，扩展也会保留原值。悬停或打开单位选择列表可以查看原因。可以临时换其他单位，或调高 `pxToUnits.precision` 后重试。

## 忽略规则与输出格式

从 0.2.0 起，在声明或规则前放置 `/* px-to-units-ignore-next */` 可以保留下一项。也可以用 `/* px-to-units-disable */` 和 `/* px-to-units-enable */` 在同一层成对标记要跳过的区域。被忽略的尺寸不会出现在悬停预览中。

按需在项目的 `.vscode/settings.json` 中添加以下选项。

```json
{
    "pxToUnits.trimZeros": true,
    "pxToUnits.strictPercent": true,
    "pxToUnits.percentBase": 375,
    "pxToUnits.ignoreProperties": ["border*", "box-shadow"],
    "pxToUnits.ignoreSelectors": [".logo", ".vendor-*"],
    "pxToUnits.convertCustomProperties": false,
    "pxToUnits.minPx": 2,
    "pxToUnits.maxPx": 640
}
```

- `trimZeros` 会去掉小数末尾的零，例如 `1.5000rem` 显示并写入为 `1.5rem`。
- `percentBase` 指定百分比参考容器宽度，默认沿用 `width`。`strictPercent` 只在目标为百分比时生效，按水平书写模式仅转换宽度及其上下限、左右定位、内外边距及其物理方向长写。高度、平移和圆角等保留原值。以上两项开关默认关闭。
- `includeProperties` 可指定允许的属性列表，`ignoreProperties` 优先。属性和选择器按完整名称匹配，`*` 表示任意片段。命中一项选择器会跳过整组及嵌套内容。`convertCustomProperties` 设为 `false` 时，跳过 CSS 自定义属性定义。
- `minPx` 和 `maxPx` 限制待转换尺寸的绝对值，含边界。选择、悬停、临时切换单位和整篇文档转换共用这些设置。

## 可处理的样式

支持 CSS、SCSS、Less 以及 HTML 和 Vue 文档中的 `<style>`、`<style lang="scss">`、`<style lang="less">`。请确保编辑器右下角显示对应的语言模式。Vue 文件需要已启用 Vue 语言支持。

仅处理声明值中的尺寸，不执行预处理器或项目脚本。选择器、字符串、注释、URL、媒体查询条件、HTML 属性及脚本保持原样。外链样式请打开源文件单独处理。遇到解析错误时先修复语法再转换。

## 设置

在设置中搜索 `@ext:liuguowei4.px-to-units-vscode`，或在 `settings.json` 中按需覆盖这些默认值。

```json
{
    "pxToUnits.unit": "vw",
    "pxToUnits.useProjectConfig": true,
    "pxToUnits.mixed": false,
    "pxToUnits.width": 1920,
    "pxToUnits.height": 1080,
    "pxToUnits.base": 16,
    "pxToUnits.precision": 4,
    "pxToUnits.keepSmall": true,
    "pxToUnits.hover": true
}
```

宽高按设计稿填写。使用 `rem` 时设置根字号 `base`，百分比默认按设计稿宽度换算。精度支持 0 到 10 位。默认保留绝对值不超过 `1px` 的细线，关闭 `keepSmall` 后仍保留零值。可在设置中选择 `dvh`、`svw` 等其他视口单位。

[在线转换器](https://liuguowei4.github.io/px-to-units/) · [项目源码](https://github.com/liuguowei4/px-to-units)
