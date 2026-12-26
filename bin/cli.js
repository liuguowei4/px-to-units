#!/usr/bin/env node
const fs = require('node:fs/promises')
const { parseArgs } = require('node:util')
const { convertFile, convertDirectory } = require('../src/files')
const { preview } = require('./preview')
const { name, version } = require('../package.json')
const warningLimit = 10

const help = `${name} ${version}

用法
  ${name} <CSS 文件或目录> [选项]

选项
  -o, --output <路径>     输出文件或目录，默认在输入旁另存，已有文件不会覆盖
  -u, --unit <单位>       vw（默认）、vh、vmin、vmax、rem、% 等
  -w, --width <像素>      设计稿宽度，默认 1920
      --height <像素>     设计稿高度，默认 1080
  -b, --base <像素>       rem 对应的根字号，默认 16
  -p, --precision <位数>  保留 0 到 10 位小数，默认 4
      --keep-small        保留绝对值不超过 1px 的尺寸（默认）
      --no-keep-small     也转换非零的细小尺寸，保留 0px
      --dry-run           预览输出路径、转换数量和警告，不写入文件
      --diff              预览并按行显示转换前后的差异，自动开启 --dry-run
      --concurrency <数>  目录转换并发数，取 1 到 16 的整数，默认 4
  -h, --help              查看帮助
  -v, --version           查看版本

示例
  ${name} style.css --width 375
  ${name} ./src --output ./dist --unit vh --height 900
  ${name} ./src -u rem -b 16 -p 3
  ${name} style.css -u rem --no-keep-small
  ${name} ./src --dry-run -o ./dist
  ${name} style.css --diff --width 375

目录会递归转换 .css 文件，保留子目录和文件名。
遇到不支持百分比或会舍入为零的尺寸时，保留原值并向标准错误输出前 ${warningLimit} 条警告。`

function parseOptions(args) {
    const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: {
            output: { type: 'string', short: 'o' },
            unit: { type: 'string', short: 'u' },
            width: { type: 'string', short: 'w' },
            height: { type: 'string' },
            base: { type: 'string', short: 'b' },
            precision: { type: 'string', short: 'p' },
            'keep-small': { type: 'boolean' },
            'no-keep-small': { type: 'boolean' },
            'dry-run': { type: 'boolean' },
            diff: { type: 'boolean' },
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
    const { 'keep-small': keep, 'no-keep-small': convertSmall, 'dry-run': dryRun, diff, ...options } = values
    if (keep && convertSmall) {
        throw new Error('--keep-small 和 --no-keep-small 不能同时使用')
    }
    if (options.concurrency !== undefined) {
        if (!/^(?:[1-9]|1[0-6])$/.test(options.concurrency)) {
            throw new Error('--concurrency 必须是 1 到 16 之间的整数')
        }
        options.concurrency = Number(options.concurrency)
    }
    return { path: positionals[0], ...options, keepSmall: !convertSmall, dryRun, diff }
}

async function run(defaultConfig) {
    let warningCount = 0
    try {
        const args = process.argv.slice(2)
        const config = !args.length && defaultConfig ? defaultConfig : parseOptions(args)
        if (!config) return
        const { dryRun, diff, ...settings } = config
        const options = {
            ...settings,
            onWarning({ file = config.path, line, column, message }) {
                if (++warningCount <= warningLimit) console.error(`警告 ${file}:${line}:${column} ${message}`)
            }
        }
        if (dryRun || diff) {
            await preview(options, diff)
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
        if (warningCount > warningLimit) console.error(`另有 ${warningCount - warningLimit} 条警告未显示。`)
    }
}

if (require.main === module) run()

module.exports = { run }
