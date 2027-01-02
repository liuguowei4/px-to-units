# ![px-to-units · Responsive CSS units](./docs/banner.svg)

[简体中文](./README.md) · **English**

[![npm](https://img.shields.io/npm/v/px-to-units?color=3153f5&label=npm)](https://www.npmjs.com/package/px-to-units)
[![npm downloads](https://img.shields.io/npm/dm/px-to-units?color=087f75)](https://www.npmjs.com/package/px-to-units)
[![CI](https://github.com/liuguowei4/px-to-units/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/liuguowei4/px-to-units/actions/workflows/checks.yml)
[![VS Code](https://img.shields.io/badge/VS_Code-Marketplace-0878bc)](https://marketplace.visualstudio.com/items?itemName=liuguowei4.px-to-units-vscode)
[![License](https://img.shields.io/badge/license-ISC-53607a)](./LICENSE)

**Choose units by CSS property and component.** Convert `px` to viewport units, `rem` or percentages in one pass. The [CLI](#cli), [Node.js API](#nodejs-api), [PostCSS](#postcss), [Vite](#vite) and [VS Code](#vs-code) share one JSON configuration.

**[Try it in your browser](https://liuguowei4.github.io/px-to-units/)** · [Quick start](#quick-start) · [Custom rules](#custom-rules) · [Explain conversions](#preview-and-explain) · [Get the VS Code extension](https://marketplace.visualstudio.com/items?itemName=liuguowei4.px-to-units-vscode)

For a 375 × 800 design with a 16px root font, the [enhanced preset](#mixed-units) in **4.1** scales width and height independently, keeps line height proportional to font size and leaves the border alone.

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

## Quick start

Use Node.js 22.12 or later. Node.js 20.x is also supported starting at 20.19. Install the package and preview the bundled stylesheet without writing any output files.

```sh
npm install -D px-to-units@4
npx px-to-units node_modules/px-to-units/example.css --width 375 --diff
```

To reproduce the opening example with 4.1, save the [sample stylesheet](./examples/card.css) as `card.css`. If you have 4.0 installed, [run 4.1 from source](#run-from-source) to try the new features.

```sh
npx px-to-units card.css --no-config --enhanced -w 375 --height 800 --trim-zeros --diff --explain
```

`--diff` shows the changed lines. `--explain` tells you why each value changed or stayed in pixels. Remove **both** flags to write `card.mixed.css` alongside the source.

In the [web converter](https://liuguowei4.github.io/px-to-units/), type a single length, paste CSS or drop in a CSS file. Choose one of six units or select **混合** (mixed), then copy or download the result. The 4.1 web interface adds **增强混合** (enhanced) under mixed mode. Processing stays in your browser. The page uses its own settings. For project rules and batch conversion, use the CLI or a build plugin.

### Run from source

From the root of the [repository](https://github.com/liuguowei4/px-to-units), run the local CLI with `node bin/cli.js` in place of `npx px-to-units`.

```sh
npm ci
node bin/cli.js examples/card.css --no-config --enhanced -w 375 --height 800 --trim-zeros --diff --explain
node bin/cli.js example.css --width 1920
```

The last command creates `example.vw.css`. It converts `96px` to `5.0000vw` and preserves the `1px` border.

To try this checkout in another project, run `npm install -D --install-links ../px-to-units` from that project's root. Adjust the path to your checkout and reinstall after changing the source.

## Project configuration

Start with a preview, then write the converted files to a separate directory.

```sh
npx px-to-units init
npx px-to-units ./src --diff
npx px-to-units ./src -o ./dist
```

`init` creates `px-to-units.config.json` for a 375 × 812 design with the classic mixed preset, an empty `rules` object and up to four decimal places. It refuses to overwrite an existing file. Use `init --enhanced` in 4.1 to start with the enhanced preset instead. Set `mixed` to `false` and leave `rules` empty for single-unit output.

If `node_modules/px-to-units/schema.json` exists next to the config file, `init` adds a `$schema` reference for editor completion. Use `init -c mobile.json` to create a named config, then pass `-c mobile.json` to select it.

This config reproduces the opening example and skips vendor styles and minified files.

```json
{
    "width": 375,
    "height": 800,
    "base": 16,
    "precision": 2,
    "trimZeros": true,
    "mixed": "enhanced",
    "exclude": ["src/vendor/**", "**/*.min.css"]
}
```

### How settings are resolved

The tools search upward for the nearest `px-to-units.config.json` and read only that file. They parse JSON without executing project scripts. Errors identify the file if the JSON, an option name or a rule is invalid.

| Entry point | Where the search starts |
| --- | --- |
| CLI, file and directory APIs | The input file's parent directory or the input directory itself. One config applies to the entire batch. |
| `convert`, `preview`, `explain`, `createConverter` | The current working directory |
| PostCSS | The directory of the input file (`from`), falling back to the current working directory |
| Vite | The Vite `root` |
| VS Code | The local file's directory, stopping at its workspace folder |

Explicit options override project settings, which override built-in defaults. Arrays and `rules` are replaced as a whole. A matching rule can override individual settings for that declaration.

- Select a file with `--config mobile.json` or `config: 'mobile.json'`. Relative paths start at the current working directory, or at `root` in Vite.
- Pass `--no-config` or `config: false` to disable project lookup.
- Project `exclude` globs are relative to the config file's directory. Batch jobs skip matches. A single-file command stops with an error if the project excludes that file. CLI `--exclude` replaces the project list and matches paths relative to the input directory.

## Mixed units

Choose one of two presets. **Classic** (`--mixed` or `mixed: true`) keeps the 4.0 behavior. **Enhanced** (`--enhanced` or `mixed: 'enhanced'`, 4.1) adds typography, logical sizes and axis-specific translations. Neither preset is enabled by default without configuration.

| Declaration | Classic | Enhanced |
| --- | --- | --- |
| `width`, `min-width`, `max-width`, `left`, `right`, `margin*`, `padding*` | `vw` | `vw` |
| `height`, `min-height`, `max-height`, `top`, `bottom` | `vh` | `vh` |
| `font-size` | `rem` | `rem` |
| `border*` including radii, `box-shadow`, `text-shadow` | Keep pixels | Keep pixels |
| `font`, `line-height`, `letter-spacing`, `word-spacing` | Global unit | `rem` |
| `inline-size` and its `min-` and `max-` forms | Global unit | `vw` |
| `block-size` and its `min-` and `max-` forms | Global unit | `vh` |
| Translation along X, Y and Z | Global unit | `vw` for X, `vh` for Y, keep Z |
| `drop-shadow()` inside `filter` or `backdrop-filter` | Global unit | Keep pixels |
| Other values | Global unit | Global unit |

The global `unit` defaults to `vw`. Logical sizes assume a horizontal writing mode. Both values in `padding: 8px 12px` use `vw`, and a unitless `line-height: 1.5` stays unitless.

The enhanced preset recognizes the `translate` property and the `translate()`, `translateX()`, `translateY()`, `translateZ()` and `translate3d()` functions in `transform`. In this 375 × 800 example, the first two offsets use different reference dimensions.

```diff
-.card { transform: translate3d(75px, 40px, 8px); }
+.card { transform: translate3d(20vw, 5vh, 8px); }
```

The converter reads literal `var()` fallbacks. It cannot know how many values a variable will supply at runtime. A custom rule overrides the entire declaration. For example, `"transform": "rem"` includes the Z offset.

For a one-off conversion to a single unit, use `npx px-to-units card.css --no-mixed -u rem --diff`. This disables both the preset and custom rules for this run. [Ignore directives and filters](#ignoring-values) still apply.

## Custom rules

Rules work with or without a preset. Ignore directives and filters take precedence, followed by custom rules, the preset and finally the global unit.

### Match a property

Use a property map when a rule applies everywhere. Exact names take priority over wildcard patterns. Patterns containing `*` are checked in the order you write them. A value of `false` keeps the original declaration and stops the search.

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

Here, `border-radius` converts to `rem` even though `border*` appears first.

### Match a component

Use an ordered array to scope a rule to a selector. The first matching entry wins, so put exceptions first.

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

Each entry requires `property` and `unit`. The optional `selector` matches the selector text of the nearest enclosing style rule. A match on any selector in a comma-separated group applies to the whole declaration. Both `property` and `selector` accept a string or an array of strings. Use `*` to match any part of a name.

A rule that converts values can override `width`, `height`, `base`, `precision`, `trimZeros`, `keepSmall`, `minPx`, `maxPx`, `percentBase` and `strictPercent`. [Rounding and percentage checks](#rounding-and-percentages) still apply.

## CLI

Pass a single CSS file or directory. Paths are relative to the working directory. Quote paths with spaces and patterns that contain shell wildcards.

```sh
# Write style.vw.css for a 375px design.
npx px-to-units style.css --width 375

# Use a 900px design height and specify the output filename.
npx px-to-units card.css -u vh --height 900 -o dist/card.css

# Convert a directory to rem with three decimal places.
npx px-to-units ./src -u rem -b 16 -p 3 -o ./dist

# Include 1px and 0.5px values.
npx px-to-units style.css -u rem --no-keep-small
```

### Preview and explain

```sh
npx px-to-units ./src -o ./dist -u rem -p 2 --dry-run
npx px-to-units ./src -o ./dist -u rem -p 2 --diff --explain
npx px-to-units ./src -o ./dist -u rem -p 2
```

- `--dry-run` lists output paths, conversion counts and warning counts.
- `--diff` adds the original (`-`) and converted (`+`) lines. It compares the input with the proposed result, even when the target already exists.
- `--explain` (4.1) lists each `px` value in declarations, including skipped values, and explains the decision. Combine it with `--diff` to see the effect in context.

All three flags work on files and directories. Each enables preview mode, which reports output conflicts without creating files, temporary files or output directories. Remove all preview flags to write the results.

The CLI prints explanations in Chinese. Here are three lines from the [opening example](./examples/card.css).

```text
  2:12 width  75px → 20vw · enhanced:width · 基准 375px
  5:18 line-height  24px → 1.5rem · enhanced:line-height · 基准 16px
  6:13 border  2px 保留 · 规则指定保留 · enhanced:border*
```

Each line starts with the original line and column. `基准` gives the reference size, `保留` means the value stayed in pixels and `规则指定保留` identifies a rule that explicitly keeps the original value. For language-independent reason codes, use [`explain()`](#explain-individual-values).

### Options

These defaults apply without a project config. The CLI accepts one of `--mixed`, `--enhanced` and `--no-mixed`. For paired flags, use only one form per command.

| Flag | Default | Purpose |
| --- | --- | --- |
| `-c, --config <path>` | Auto | Select a JSON config file |
| `--no-config` | Off | Skip project settings |
| `--mixed` / `--enhanced` | Off | Use the classic or enhanced preset |
| `--no-mixed` | Off | Disable the preset and all custom rules |
| `-u, --unit <unit>` | `vw` | Set the global [target unit](#units-and-conversion) |
| `-w, --width <px>` | `1920` | Set the design width |
| `--height <px>` | `1080` | Set the design height |
| `-b, --base <px>` | `16` | Set the pixel size of `1rem` |
| `-p, --precision <digits>` | `4` | Keep 0–10 decimal places |
| `--trim-zeros` / `--no-trim-zeros` | Off | Remove trailing fractional zeros after rounding |
| `--keep-small` / `--no-keep-small` | On | Preserve lengths with an absolute value of at most `1px` |
| `--min-px <n>` / `--max-px <n>` | `0` / no maximum | Set inclusive bounds on absolute values |
| `--percent-base <px>` | `width` | Set the reference width for percentages |
| `--strict-percent` / `--no-strict-percent` | Off | Restrict percentages to common width-based properties |
| `--include-prop <pattern>` | All | Only convert matching properties. Repeatable. |
| `--ignore-prop <pattern>` | None | Skip matching properties. Repeatable. |
| `--ignore-selector <pattern>` | None | Skip matching rules and their descendants. Repeatable. |
| `--custom-properties` / `--no-custom-properties` | On | Convert custom property definitions |
| `--exclude <glob>` | None | Skip matching paths in a directory. Repeatable. |
| `-o, --output <path>` | Automatic | Specify an output filename or directory |
| `--concurrency <n>` | `4` | Read and write 1–16 files at a time |
| `--dry-run` / `--diff` / `--explain` | Off | Preview paths, changed lines or individual decisions |
| `--watch` | Off | Watch for new and changed CSS files |
| `-h, --help` / `-v, --version` | | Print help or the version |

### Watch mode

```sh
npx px-to-units card.css -u rem --trim-zeros --watch
npx px-to-units ./src -o ./dist -w 375 --exclude "vendor/**" --exclude "**/*.min.css" --watch
```

After the first pass, the watcher checks file metadata every 500 ms and rereads only new or changed CSS. It handles empty directories and editors that replace a file on save. Press `Ctrl+C` to stop. Watch mode is incompatible with preview flags.

- Adding, changing or removing an automatically discovered config triggers a new conversion. Invalid settings leave the last successful output in place. Fix the config to resume. Changes to the output suffix leave earlier files intact.
- The watcher only replaces unmodified files it created during **this run**. It protects pre-existing files, manual edits and symlinks. Choose a fresh output directory when restarting, or resolve any conflicts and save the source again.
- A CSS parse error leaves that file's last good output intact while other files continue to update. Deleting a source file leaves the generated file in place.

### Output paths and file protection

| Input | Settings | Output |
| --- | --- | --- |
| `card.css` | `-u rem` | `card.rem.css` |
| `card.css` | `-u "%"` | `card.percent.css` |
| `card.css` | A mixed preset or nonempty `rules` | `card.mixed.css` |
| `src` containing `ui/card.css` | Defaults | `src.vw/ui/card.css` |
| `src` containing `ui/card.css` | A mixed preset or nonempty `rules` | `src.mixed/ui/card.css` |
| `src` containing `ui/card.css` | `-o dist` | `dist/ui/card.css` |

Directory scans include `.css` files recursively, regardless of extension case. They skip `.git`, `node_modules`, symlinks encountered during traversal and the current output directory. Only CSS files are written. Asset URLs stay unchanged, so make sure relative paths still resolve at the destination.

A one-time batch checks for conflicts and parses all inputs before creating output directories. Existing targets and parse failures prevent the batch from writing any results. An I/O failure during writing, such as a full disk, can leave completed files in place. The CLI exits with a nonzero status on failure. To resolve a conflict, choose a different output path or move the existing file.

A batch buffers up to 4 MiB of converted output in memory. Additional output goes to a system temporary directory, which is cleaned up on success or error. Input files, active batches and CSS parsing need additional memory. For large files, use `--concurrency 1` to read one file at a time.

## Units and conversion

| Unit | Formula | Example with defaults |
| --- | --- | --- |
| `vw`, `vi` | px ÷ width × 100 | `192px` → `10.0000vw` |
| `vh`, `vb` | px ÷ height × 100 | `108px` → `10.0000vh` |
| `vmin` | px ÷ shorter side × 100 | `108px` → `10.0000vmin` |
| `vmax` | px ÷ longer side × 100 | `192px` → `10.0000vmax` |
| `rem` | px ÷ root font size | `24px` → `1.5000rem` |
| `%` | px ÷ `percentBase` × 100 | `192px` → `10.0000%` |

Viewport units also support the `s`, `l` and `d` prefixes, including `svw`, `lvmin` and `dvh`. The `vi` and `vb` formulas assume a horizontal writing mode.

The CLI and Node.js API process plain CSS. Save input files as UTF-8. Conversion applies to lengths in declaration values, including custom properties, `calc()` expressions and `var()` fallbacks. Selectors, strings, comments, URLs and media query conditions stay intact.

```css
/* Input */
.icon-16px {
    width: calc(100% - 192px);
    margin: -12.5px 0.5px;
    border: 1px solid #ccc;
    background: url("logo-32px.png") 96px 0;
}

/* With default settings */
.icon-16px {
    width: calc(100% - 10.0000vw);
    margin: -0.6510vw 0.5px;
    border: 1px solid #ccc;
    background: url("logo-32px.png") 5.0000vw 0;
}
```

### Ignoring values

Use standalone CSS comments to protect individual declarations or entire sections. Only `75px` converts here.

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

`ignore-next` skips the next declaration, rule or at-rule at the same level, even across ordinary comments. You can nest `disable` and `enable` pairs. Each disabled region ends at the matching directive at the same level or the end of its block. Strings and comments inside declaration values cannot trigger a directive. The converter preserves these comments, so check that earlier build steps preserve them too.

Use settings for exclusions that apply throughout a project.

```js
const { convert } = require('px-to-units')
const css = convert('.card{padding:24px;border:2px solid}.logo{width:32px}', {
    config: false,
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

- `includeProperties`, `ignoreProperties` and `ignoreSelectors` accept a string or an array of strings. Patterns match the entire name, with `*` matching any sequence. Ordinary property names are case-insensitive. Selectors and custom property names are case-sensitive. Exclusions win. Omit `includeProperties` to include all properties or use `[]` to include none.
- If one selector in a group matches `ignoreSelectors`, the whole rule and its descendants are skipped. Setting `convertCustomProperties: false` skips definitions like `--gap: 16px` while allowing fallbacks such as `margin: var(--gap, 16px)`.
- `minPx` and `maxPx` apply to absolute values, including the boundaries. The default `keepSmall: true` also protects values up to `1px` in magnitude. To include values from `0.5px` through `10px`, set `minPx: 0.5, maxPx: 10, keepSmall: false`.
- With directory inputs, `convertDirectory` and `previewFiles` accept `exclude: ['vendor/**', '**/*.min.css']` relative to the input directory. Use project exclusions for single files.

### Rounding and percentages

`trimZeros: true` or `--trim-zeros` removes trailing fractional zeros after rounding to `precision` decimal places. For example, `1.5000rem` becomes `1.5rem` and `10.0000vw` becomes `10vw`.

If a nonzero value would round to zero, every target unit preserves the original length and reports `ROUNDED_TO_ZERO`. With a 1920px design width and zero decimal places, `8px` stays in pixels. Increase precision to two places for `0.42vw`. Turning off `keepSmall` still preserves zero and values that would round to zero.

Percentages use `percentBase`, which defaults to `width`. Set it to the actual reference width. CSS percentage bases depend on the property and the surrounding layout. The converter cannot measure nested containers.

```sh
npx px-to-units card.css --no-config -u "%" --percent-base 375 --strict-percent --trim-zeros --diff
```

```diff
-.card { width: 75px; height: 75px; transform: translateX(75px); }
+.card { width: 20%; height: 75px; transform: translateX(75px); }
```

Here the height may depend on the containing block's height, and the translation may depend on the element's own width. Strict mode preserves both.

- By default, percentage conversion covers recognized layout contexts such as dimensions and their limits, margins, padding, offsets, gaps, corner radii, grid tracks, background size and position, and 2D translations in `transform`. Supported functions include `calc()`, `min()`, `max()`, `clamp()` and `var()` fallbacks. Border widths, shadows, font sizes, line heights, custom property definitions and unknown functions retain pixels.
- `strictPercent: true` assumes horizontal writing. It limits conversion to `width`, `min-width`, `max-width`, `left`, `right`, `margin`, `padding` and the physical margin and padding longhands. Function checks still apply.

Unsupported percentage contexts produce `UNSUPPORTED_PERCENTAGE`. Neither warning counts as a conversion. Zero, small values and intentional exclusions produce no warning. The CLI prints the first ten warnings to stderr with file, line and column, followed by the number omitted. Warnings alone do not cause a failed exit. The web converter summarizes skipped values and VS Code provides hover details.

## Node.js API

Both CommonJS and ES modules are supported. `convert` returns a CSS string synchronously. `convertFile` resolves to the output path. `convertDirectory` resolves to an array of absolute output paths.

```js
const { convert, convertFile, convertDirectory } = require('px-to-units')

const css = convert('.card { width: 75px; }', { config: false, width: 375 })
console.log(css) // .card { width: 20.0000vw; }

async function build() {
    const file = await convertFile({ path: 'card.css', unit: 'rem', base: 16 })
    const files = await convertDirectory({ path: 'src', output: 'dist', unit: 'vh', height: 900 })
    console.log(file, files)
}

build().catch(console.error)
```

Pass `config: false` to use only the supplied options and built-in defaults. To keep the project's dimensions while forcing a single target unit, pass `{ mixed: false, rules: {}, unit: 'rem' }`. Setting `mixed: false` alone leaves custom rules active.

### Preview a string

`preview(css, options)` returns the converted CSS, the number of values changed, a list of changes and all warnings. Line and column numbers refer to the original input and start at 1.

```js
import { preview } from 'px-to-units'

const result = preview('a{width:24px}', { config: false, unit: 'rem', precision: 2 })
console.log(result.css)        // a{width:1.50rem}
console.log(result.count)      // 1
console.log(result.changes[0]) // { property: 'width', before: '24px', after: '1.50rem', line: 1, column: 9 }
console.log(result.warnings)   // []
```

Changes made by a preset or custom rule also include `unit` and `rule`. For example, `mixed:width` identifies the classic width rule, `enhanced:font` the enhanced font rule, `margin*` a property pattern and `rules[0]` the first entry in an ordered array.

### Explain individual values

In 4.1, `explain(css, options)` returns the same fields as `preview` plus `decisions`. This array covers every `px` length in declaration values, in source order.

```js
import { explain } from 'px-to-units'

const result = explain('a{line-height:24px;border:2px solid}', {
    config: false,
    mixed: 'enhanced',
    trimZeros: true
})

for (const { property, before, after, reason } of result.decisions) {
    console.log(property, before, after, reason)
}
// line-height 24px 1.5rem CONVERTED
// border 2px 2px RULE_DISABLED
```

A decision includes `property`, `before`, `after`, `line`, `column` and `reason`. When applicable, it also includes the target `unit`, the `reference` in pixels and the matching `rule`. Skipped values have identical `before` and `after` strings.

| `reason` | Meaning |
| --- | --- |
| `CONVERTED` | The value changed |
| `ZERO`, `KEEP_SMALL` | The value is zero or protected by `keepSmall` |
| `BELOW_MIN`, `ABOVE_MAX` | The absolute value is outside the configured range |
| `RULE_DISABLED` | A custom rule or preset preserves the value |
| `IGNORE_NEXT`, `DISABLED` | An ignore directive applies |
| `IGNORED_SELECTOR`, `IGNORED_PROPERTY` | A selector or property exclusion matched |
| `NOT_INCLUDED` | The property did not match `includeProperties` |
| `CUSTOM_PROPERTY` | Conversion of custom property definitions is off |
| `UNSUPPORTED_PERCENTAGE`, `ROUNDED_TO_ZERO` | A percentage or rounding check preserved the value and raised a warning |

### Preview files

`previewFiles` is an async generator for a file or directory. It yields the original `source`, converted `css`, input and target paths, counts and whether the target existed at the time of the check. In 4.1, pass `explain: true` to include `decisions` for each file.

```js
import { previewFiles } from 'px-to-units'

const options = { path: 'src', output: 'dist', unit: 'rem', concurrency: 2, explain: true }
for await (const file of previewFiles(options)) {
    console.log(file.input, file.target, file.count, file.warningCount, file.exists)
    console.table(file.decisions)
}
```

For directory inputs, `previewFiles` and `convertDirectory` both accept `concurrency` from 1 to 16, defaulting to 4.

### Reuse settings across conversions

In 4.1, `createConverter(options)` takes a snapshot of the resolved configuration and compiles the rules once. Use it when processing many CSS strings with the same settings.

```js
import { createConverter } from 'px-to-units'

const converter = createConverter({ config: false, mixed: 'enhanced', width: 375, trimZeros: true })
const styles = ['a{width:75px}', 'b{line-height:24px}']
console.log(styles.map(css => converter.convert(css)))
// ['a{width:20vw}', 'b{line-height:1.5rem}']

console.log(converter.preview(styles[0]).count)             // 1
console.log(converter.explain(styles[1]).decisions[0].rule) // enhanced:line-height
```

The top-level functions resolve the nearest file on each call and cache up to 64 validated configurations per process. An existing converter keeps its snapshot. Create a new instance to pick up edited settings.

Use `loadConfig()` to inspect the selected project file and its options. It returns `{ filename, options }` with an absolute filename, or `undefined` when lookup is disabled or no default config is found. Pass `cwd` to set the search directory. An explicit `config` path resolves relative to that directory.

```js
import { loadConfig, createConverter } from 'px-to-units'

const project = loadConfig({ cwd: './src' })
const converter = createConverter({ ...project?.options, config: false })
```

### TypeScript and warnings

The package includes declarations for the public API.

| Use | Types |
| --- | --- |
| Conversion and files | `Unit`, `ConversionSettings`, `ConvertOptions`, `FileOptions`, `DirectoryOptions` |
| Configuration and rules | `ProjectConfig`, `ConversionRules`, `ConversionRule`, `RuleAction` |
| Results and warnings | `ConversionPreview`, `ConversionChange`, `FilePreview`, `ConversionWarning` |
| Explanations and reusable converters (4.1) | `ConversionExplanation`, `ConversionDecision`, `DecisionReason`, `Converter` |

Pass `onWarning` to receive a callback for each warning. The Node.js conversion functions print nothing by default. A warning includes `code`, `message`, `property`, the original `value`, target `unit`, one-based `line` and `column`, and `file` when processing a file.

```ts
import { convert, type ConvertOptions } from 'px-to-units'

const options: ConvertOptions = {
    config: false,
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

## PostCSS

For PostCSS 8, install the package and add `px-to-units/postcss` to `postcss.config.cjs`. Use one conversion plugin per stylesheet.

```sh
npm install -D postcss@8 px-to-units@4
```

```js
module.exports = {
    plugins: {
        'px-to-units/postcss': { unit: 'rem', base: 16, precision: 2 }
    }
}
```

With these settings and no project overrides, `margin: 24px 1px` becomes `margin: 1.50rem 1px`. You can also run the plugin in a script.

```js
import postcss from 'postcss'
import pxToUnits from 'px-to-units/postcss'

const result = await postcss([pxToUnits({ config: false, width: 375, precision: 2 })])
    .process('.card { width: 75px; }', { from: 'card.css' })
console.log(result.css) // .card { width: 20.00vw; }
```

`pxToUnits()` reads project rules and exclusions. It accepts the same conversion options as the [Node.js API](#nodejs-api). The plugin edits declarations in the existing PostCSS tree during `OnceExit`, preserving upstream changes and source mappings. Warnings are available through `result.warnings()` by default. Provide `onWarning` to send them to your callback instead.

## Vite

The `px-to-units/vite` entry point supports Vite 7 and 8. Vite is optional for other entry points. Run `npm install -D px-to-units@4` in your Vite project, then add the plugin to `vite.config.ts` or `vite.config.js`.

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

Vite converts imported styles during development and production builds, leaving source files untouched. For example, `src/card.css` produces the following CSS before minification.

```diff
-.card { width: 75px; border: 1px solid; }
+.card { width: 20.00vw; border: 1px solid; }
```

Call `pxToUnits()` without arguments to use the [project configuration](#project-configuration). The dev server watches for config changes. Without a config, the defaults are `vw`, a 1920px design width and four decimal places. To use independent settings, pass `pxToUnits({ config: false, unit: 'rem', base: 16 })`.

- The plugin accepts the shared conversion, filtering and formatting settings. By default Vite reports one warning per module. Pass `onWarning` to handle each occurrence yourself.
- `include` and `exclude` accept globs, regular expressions or arrays of both. Exclusions take precedence. Relative globs resolve from Vite's `root`. Paths are matched without query parameters. Inline Vue styles use the `.vue` file's path.
- Plain CSS, CSS Modules, `?inline` and Vue component styles are supported. Vite compiles SCSS, Less and other preprocessor inputs with the project's installed preprocessors first. Existing PostCSS settings still run.
- Direct imports from `node_modules` and `?raw` requests are skipped. Vite merges CSS `@import` rules before conversion, so imported content follows its entry file. To preserve a third-party stylesheet, import it separately from JavaScript or TypeScript and exclude its entry.

## VS Code

Install [PX to Units](https://marketplace.visualstudio.com/items?itemName=liuguowei4.px-to-units-vscode) in VS Code 1.96 or newer. The extension runs locally and works without the npm package.

```sh
code --install-extension liuguowei4.px-to-units-vscode
```

Open a CSS, SCSS or Less file, or a `<style>` block in HTML or Vue. Hover over a length to see its target unit, conversion base and matching rule. The extension supports multiple cursors and selections. It leaves saving to you.

| Action | How to run it |
| --- | --- |
| Convert a selection or the value at the cursor | `Ctrl+Alt+U` on Windows and Linux or `⌘+⌥+U` on macOS |
| Pick a unit for one edit | Right-click and choose `选择目标单位并转换…` (`pxToUnits.convertAs`) |
| Convert the whole document | Search for `PX to Units` in the Command Palette and select `转换文档中的所有 px` (`pxToUnits.convertDocument`) |

Choosing a unit for one edit temporarily disables the mixed preset and custom rules. Ignore directives and filters still apply.

Extension 0.3.0 and later read local project settings. Explicit `pxToUnits.*` settings override the corresponding global project values. Set `pxToUnits.useProjectConfig` to `false` to turn off lookup. Use `pxToUnits.mixed: true` for classic mode. For enhanced mode, use extension **0.4.0** or later and set `"pxToUnits.mixed": "enhanced"` in VS Code or `"mixed": "enhanced"` in the project config.

If you installed the old extension `liuguowei4.px-to-units` manually, uninstall it to prevent duplicate commands. Your `pxToUnits.*` settings still apply. For offline installation, look for a `px-to-units-vscode-*.vsix` asset in [GitHub Releases](https://github.com/liuguowei4/px-to-units/releases) and choose **Install from VSIX…** in the Extensions view. See the [extension guide](https://github.com/liuguowei4/px-to-units/blob/main/vscode/README.md) for details.

## Upgrading

- **4.0 to 4.1** — `mixed: true` and `--mixed` keep the classic preset. Opt in to enhanced rules when every tool reading the config supports them. The new explanation and converter APIs are optional.
- **3.3 to 4.x** — Single-unit conversion and output names stay the same when there is no project config or active rule. Version 4 searches parent directories automatically. Use `--no-config` or `config: false` to isolate a project. If a script depends on a filename such as `card.vw.css`, specify `-o` when enabling mixed units or custom rules.
- **2.x to 3.x** — Existing CLI and Node.js calls still work. Import the Vite plugin from `px-to-units/vite`.
- **Earlier package names** — Replace imports of `replace-px` or `px-convert-vw` with `require('px-to-units')`. The `px-convert-vw` CLI alias and `require('./')` in the repository still work. For older HTTPS clones, run `git remote set-url origin https://github.com/liuguowei4/px-to-units.git`.
- **Legacy settings** — `replace` and `divisor` remain supported. In new code use `unit` with `width`, `height` or `base`. Without arguments, `npm run dev` and `node index.js` still use `config` from the repository's `package.json`. To pass CLI options, run `npm run dev -- src -u rem -o dist`.

## Development

### Tests and benchmarks

Run `npm ci` in the repository root. Then use `npm test` for conversion, preview, file protection, CLI, web, PostCSS and Vite tests. Use `npm run typecheck` to verify the CommonJS and ESM declarations.

`npm run benchmark` measures batch conversion time and peak process memory. To compare with another checkout that already has dependencies installed, run `npm run benchmark -- ../px-to-units-4.0.0/index.js`. The benchmark generates 320 CSS files, half containing `px`, runs each version in a separate process, verifies every output and removes the samples. Results depend on the machine and workload.

### Build the extension

Use Node.js 22.12 or newer. From the repository root, run the following commands after `npm ci`.

```sh
npm ci --prefix vscode
npm --prefix vscode test
npm run pack:vscode
code --install-extension ./vscode/px-to-units-vscode-0.4.0.vsix
```

### Run the web converter

Build the files in `web/` and serve `dist/` with a static HTTP server.

```sh
npm run build:web
python -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open [localhost on port 4173](http://127.0.0.1:4173/). On pushes to `main`, the [Pages workflow](.github/workflows/pages.yml) runs tests, builds the site and publishes the static files to GitHub Pages.

## License

[ISC](./LICENSE)
