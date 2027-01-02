import { convert, convertFile, convertDirectory, preview, previewFiles, loadConfig, type ConversionRule } from 'px-to-units'
import type { ConversionChange, ConversionWarning, ConvertOptions, DirectoryOptions, FileOptions, FilePreview, Unit } from 'px-to-units'
import postcss from 'postcss'
import pxPostcss from 'px-to-units/postcss'
import pxToUnits from 'px-to-units/vite'
import type { Plugin } from 'vite'
import { createConverter, explain, type ConversionDecision, type Converter, type DecisionReason } from 'px-to-units'

const engine: Converter = createConverter({ mixed: 'enhanced', base: 20 })
const reason: DecisionReason = engine.explain('a{line-height:24px}').decisions[0].reason
const detail: ConversionDecision = explain('a{height:24px}', { mixed: 'enhanced' }).decisions[0]
for await (const file of previewFiles({ path: 'src', explain: true })) {
    file.decisions.map(item => item.reference)
}
// @ts-expect-error 拼错的预设
createConverter({ mixed: 'mobile' })
// @ts-expect-error 诊断开关只能是布尔值
previewFiles({ path: 'src', explain: 'yes' })

const warnings: ConversionWarning[] = []
const unit: Unit = 'dvh'
const options: ConvertOptions = {
    unit, height: 812, precision: 2,
    minPx: '2', maxPx: 240, trimZeros: true, includeProperties: ['margin*', 'padding*'] as const,
    ignoreSelectors: '.vendor', convertCustomProperties: false,
    onWarning(warning) {
        warnings.push(warning)
        const code: 'UNSUPPORTED_PERCENTAGE' | 'ROUNDED_TO_ZERO' = warning.code
        const file: string | undefined = warning.file
        const line: number = warning.line
        // @ts-expect-error 回调参数应具有明确的字段类型
        warning.column.toUpperCase()
    }
}

const css: string = convert('a { height: 192px }')
const result: string = convert(css, options)
const input: FileOptions = { ...options, path: 'a.css' }
const file: string = await convertFile(input)
const dir: DirectoryOptions = { ...options, path: 'src', concurrency: 4, exclude: ['vendor/**', '**/*.min.css'] }
const files: string[] = await convertDirectory(dir)
const plugin: Plugin = pxToUnits({ ...options, include: 'src/**' })
const change: ConversionChange = preview(css, options).changes[0]
const rule: ConversionRule = { selector: ['.title', '.hero*'], property: 'font-size', unit: 'rem', base: 20 }
const origin: string | undefined = change.rule
const actual: Unit | undefined = change.unit
const filename: string | undefined = loadConfig()?.filename
pxPostcss({ mixed: true, rules: [rule, { property: ['border*', 'box-shadow'], unit: false }] })
// @ts-expect-error 列表中的规则需要 property
convert(css, { rules: [{ selector: '.title', unit: 'rem' }] })
for await (const page of previewFiles(dir)) {
    const file: FilePreview = page
    const target: string = page.target
    const exists: boolean = page.exists
}
const processed = await postcss([pxPostcss(options)]).process(css, { from: undefined })

// @ts-expect-error PostCSS 也只支持指定的目标单位
pxPostcss({ unit: 'em' })
// @ts-expect-error 预览文件需要输入路径
previewFiles({})
// @ts-expect-error 目录排除模式只支持路径字符串或数组
convertDirectory({ path: 'src', exclude: [false] })
// @ts-expect-error 去尾零设置需要布尔值
preview(css, { trimZeros: 1 })
// @ts-expect-error 只支持指定的目标单位
convert(css, { unit: 'px' })
// @ts-expect-error 不允许带单位的设计稿尺寸
convert(css, { width: '375px' })
// @ts-expect-error 文件转换是异步操作
const path: string = convertFile(input)
