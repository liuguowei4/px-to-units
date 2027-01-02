#!/usr/bin/env node
const fs = require('node:fs/promises')
const path = require('node:path')
const { parseArgs } = require('node:util')
const { CONFIG_NAME } = require('../src/config')
const { convertFile, convertDirectory } = require('../src/files')
const { preview } = require('./preview')
const { name, version } = require('../package.json')
const warningLimit = 10

const help = `${name} ${version}

用法
  ${name} init [--enhanced] [--config <路径>]
  ${name} <CSS 文件或目录> [选项]

选项
  -c, --config <路径>     指定 JSON 配置，默认从输入位置向上查找 ${CONFIG_NAME}
      --no-config         跳过项目配置
      --mixed             开启混合预设，宽度用 vw、高度用 vh、字号用 rem
      --enhanced          增强混合，文字排版使用 rem，平移按横纵轴分别换算
      --no-mixed          临时停用预设和自定义规则，仅使用目标单位
  -o, --output <路径>     输出文件或目录，默认在输入旁另存，已有文件不会覆盖
  -u, --unit <单位>       vw（默认）、vh、vmin、vmax、rem、% 等
  -w, --width <像素>      设计稿宽度，默认 1920
      --height <像素>     设计稿高度，默认 1080
  -b, --base <像素>       rem 对应的根字号，默认 16
  -p, --precision <位数>  保留 0 到 10 位小数，默认 4
      --trim-zeros        舍入后去掉小数末尾的零，如 1.5000rem → 1.5rem
      --no-trim-zeros     保留指定小数位数
      --percent-base <值> 百分比参考宽度，默认使用 --width
      --strict-percent    百分比仅换算宽度、左右定位和常用内外边距
      --no-strict-percent 关闭百分比严格模式
      --keep-small        保留绝对值不超过 1px 的尺寸（默认）
      --no-keep-small     也转换非零的细小尺寸，保留 0px
      --min-px <数>       仅转换绝对值大于等于该值的尺寸，仍遵循细线保护
      --max-px <数>       仅转换绝对值小于等于该值的尺寸
      --include-prop <名> 只处理匹配属性，可用 *，可重复
      --ignore-prop <名>  忽略匹配属性，可用 *，可重复
      --ignore-selector <选择器>  跳过匹配的规则及子树，可用 *，可重复
      --no-custom-properties     跳过 CSS 自定义属性的定义
      --custom-properties        允许转换 CSS 自定义属性的定义
      --exclude <模式>    目录中排除匹配路径，支持 glob，可重复
      --watch             持续监听文件或目录，按 Ctrl+C 退出
      --dry-run           预览输出路径、转换数量和警告，不写入文件
      --diff              预览并按行显示转换前后的差异，自动开启 --dry-run
      --explain           逐个说明尺寸的转换或保留原因，只预览，可与 --diff 组合
      --concurrency <数>  目录转换并发数，取 1 到 16 的整数，默认 4
  -h, --help              查看帮助
  -v, --version           查看版本

示例
  ${name} init
  ${name} style.css --enhanced --width 375 --height 812 --trim-zeros --explain
  ${name} style.css --mixed --width 375 --height 812 --trim-zeros --diff
  ${name} ./src -c mobile.json -o ./dist
  ${name} style.css --width 375
  ${name} ./src --output ./dist --unit vh --height 900
  ${name} ./src -u rem -b 16 -p 3
  ${name} style.css -u rem --no-keep-small
  ${name} ./src --dry-run -o ./dist
  ${name} style.css --diff --width 375
  ${name} ./src -o ./dist --watch --trim-zeros --exclude "**/*.min.css"
  ${name} style.css --ignore-prop "border*" --ignore-selector ".logo" --diff

目录会递归转换 .css 文件，保留子目录和文件名。
遇到不支持百分比或会舍入为零的尺寸时，保留原值并向标准错误输出前 ${warningLimit} 条警告。`

async function initProject(file = CONFIG_NAME, enhanced = false) {
    if (!file.trim() || path.extname(file).toLowerCase() !== '.json') throw new Error('init 请指定 .json 文件')
    const schema = './node_modules/px-to-units/schema.json'
    const hasSchema = await fs.access(path.join(path.dirname(file), schema)).then(() => true, () => false)
    const template = {
        $schema: hasSchema ? schema : undefined,
        unit: 'vw', width: 375, height: 812, base: 16, precision: 4,
        trimZeros: true, keepSmall: true, mixed: enhanced ? 'enhanced' : true,
        rules: {},
        exclude: ['node_modules/**', 'dist/**', '**/*.min.css']
    }
    await fs.writeFile(file, JSON.stringify(template, null, 2) + '\n', { flag: 'wx' })
    console.log(`已创建项目配置 ${path.resolve(file)}`)
}

function parseOptions(args) {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: {
            config: { type: 'string', short: 'c' },
            'no-config': { type: 'boolean' },
            mixed: { type: 'boolean' },
            enhanced: { type: 'boolean' },
            'no-mixed': { type: 'boolean' },
            output: { type: 'string', short: 'o' },
            unit: { type: 'string', short: 'u' },
            width: { type: 'string', short: 'w' },
            height: { type: 'string' },
            base: { type: 'string', short: 'b' },
            precision: { type: 'string', short: 'p' },
            'trim-zeros': { type: 'boolean' },
            'no-trim-zeros': { type: 'boolean' },
            'percent-base': { type: 'string' },
            'strict-percent': { type: 'boolean' },
            'no-strict-percent': { type: 'boolean' },
            'keep-small': { type: 'boolean' },
            'no-keep-small': { type: 'boolean' },
            'min-px': { type: 'string' },
            'max-px': { type: 'string' },
            'include-prop': { type: 'string', multiple: true },
            'ignore-prop': { type: 'string', multiple: true },
            'ignore-selector': { type: 'string', multiple: true },
            'no-custom-properties': { type: 'boolean' },
            'custom-properties': { type: 'boolean' },
            exclude: { type: 'string', multiple: true },
            watch: { type: 'boolean' },
            'dry-run': { type: 'boolean' },
            diff: { type: 'boolean' },
            explain: { type: 'boolean' },
            concurrency: { type: 'string' },
            help: { type: 'boolean', short: 'h' },
            version: { type: 'boolean', short: 'v' }
        }
    })
    if (values.help || values.version) {
        console.log(values.help ? help : version)
        return
    }
    if (positionals.length !== 1 || !positionals[0].trim()) {
        throw new Error(`请指定一个 CSS 文件或目录。运行 ${name} --help 查看用法。`)
    }
    if (positionals[0] === 'init') {
        if (Object.keys(values).some(key => !['config', 'enhanced'].includes(key))) {
            throw new Error('init 只接受 --config 和 --enhanced 参数')
        }
        return { init: true, config: values.config, enhanced: values.enhanced }
    }
    if (values.watch && (values['dry-run'] || values.diff || values.explain)) {
        throw new Error('--watch 不能和 --dry-run、--diff 或 --explain 同时使用')
    }
    if (values.enhanced) {
        if (values.mixed || values['no-mixed']) throw new Error('--enhanced 不能和 --mixed 或 --no-mixed 同时使用')
        values.mixed = 'enhanced'
        delete values.enhanced
    }
    const mapping = {
        'dry-run': 'dryRun', 'trim-zeros': 'trimZeros', 'strict-percent': 'strictPercent',
        'keep-small': 'keepSmall', 'percent-base': 'percentBase', 'custom-properties': 'convertCustomProperties',
        'min-px': 'minPx', 'max-px': 'maxPx', 'include-prop': 'includeProperties',
        'ignore-prop': 'ignoreProperties', 'ignore-selector': 'ignoreSelectors'
    }
    // 只传入用户明确给出的选项，默认值由转换核心在合并项目配置后填充。
    const options = { path: positionals[0] }
    for (const [flag, value] of Object.entries(values)) {
        const negative = flag.startsWith('no-')
        const key = negative ? flag.slice(3) : flag
        if (negative && values[key] !== undefined) throw new Error(`--${key} 和 --${flag} 不能同时使用`)
        options[mapping[key] ?? key] = negative ? false : value
    }
    if (options.mixed === false) options.rules = {}
    if (options.concurrency !== undefined) {
        if (!/^(?:[1-9]|1[0-6])$/.test(options.concurrency)) {
            throw new Error('--concurrency 必须是 1 到 16 之间的整数')
        }
        options.concurrency = Number(options.concurrency)
    }
    return options
}

async function run(defaultConfig) {
    let warningCount = 0
    function flushWarnings() {
        if (warningCount > warningLimit) console.error(`另有 ${warningCount - warningLimit} 条警告未显示。`)
        warningCount = 0
    }
    try {
        const args = process.argv.slice(2)
        const config = !args.length && defaultConfig ? defaultConfig : parseOptions(args)
        if (!config) return
        if (config.init) {
            await initProject(config.config, config.enhanced)
            return
        }
        const { dryRun, diff, watch, ...settings } = config
        const options = {
            ...settings,
            onWarning({ file = config.path, line, column, message }) {
                if (++warningCount <= warningLimit) console.error(`警告 ${file}:${line}:${column} ${message}`)
            }
        }
        if (dryRun || diff || options.explain) {
            await preview(options, diff)
            return
        }
        if (watch) {
            await require('./watch').watch(options, flushWarnings)
            return
        }
        const input = await fs.stat(options.path)
        if (input.isDirectory()) {
            const outputs = await convertDirectory(options)
            console.log(`已转换 ${outputs.length} 个 CSS 文件`)
            for (const file of outputs) console.log(file)
        } else if (input.isFile()) {
            const output = await convertFile(options)
            console.log(`转换完成：${output}`)
        } else {
            throw new Error('输入必须是 CSS 文件或目录')
        }
    } catch (error) {
        const message = error.code === 'EEXIST'
            ? `文件已存在，未覆盖：${error.dest ?? error.path}。请更改输出路径或移走已有文件。`
            : error.message
        console.error(`转换失败：${message}`)
        process.exitCode = 1
    } finally {
        flushWarnings()
    }
}

if (require.main === module) run()

module.exports = { run }
