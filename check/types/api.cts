import px = require('px-to-units')
import plugin = require('px-to-units/vite')
import postcss = require('postcss')
import pxPostcss = require('px-to-units/postcss')

const css: string = px.convert('a { width: 20px }', { replace: '%', divisor: '375' })
const file: Promise<string> = px.convertFile({ path: 'a.css', output: 'b.css', base: 16, unit: 'rem' })
const files: Promise<string[]> = px.convertDirectory({ path: 'src', keepSmall: false })

const unit: plugin.Unit = 'svmin'
const options: plugin.Options = { unit, include: ['src/**', /theme\.css$/], exclude: '**/vendor/**' }
plugin(options)

const preview: px.ConversionPreview = px.preview(css, { unit: 'rem' })
const project: px.ProjectConfig | undefined = px.loadConfig({ cwd: 'src' })?.options
const prepared: px.Converter = px.createConverter({ mixed: 'enhanced' })
const explanation: px.ConversionExplanation = prepared.explain(css)
const ref: number | undefined = px.explain(css).decisions[0].reference
plugin({ mixed: 'enhanced' })
pxPostcss({ mixed: 'enhanced' })
const rules: px.ConversionRules = { 'margin*': 'vw', height: 'vh', 'border*': false, 'font-size': { unit: 'rem', base: 16 } }
px.convert(css, { config: false, mixed: true, rules })
plugin({ config: 'mobile.json', rules })
// @ts-expect-error 不能把不支持的单位作为属性动作
px.convert(css, { rules: { width: 'em' } })
// @ts-expect-error 使用 false 禁用配置
px.loadConfig({ config: true })
const postcssOptions: pxPostcss.Options = {
    width: 375, strictPercent: true, percentBase: '320', trimZeros: true,
    ignoreSelectors: ['.legacy', '.logo*'], ignoreProperties: 'border*',
    onWarning: w => console.warn(w.message)
}
postcss([pxPostcss(postcssOptions)]).process(css)
postcss([pxPostcss]).process(css)

// @ts-expect-error 属性模式只接受字符串
px.preview(css, { ignoreProperties: /border/ })
// @ts-expect-error 严格模式需要布尔值
pxPostcss({ strictPercent: 'yes' })
// @ts-expect-error PostCSS 插件不处理 Vite 的路径选项
pxPostcss({ include: '**/*.css' })
// @ts-expect-error 并发数需要使用数值
px.previewFiles({ path: 'src', concurrency: '4' })
// @ts-expect-error 文件转换需要输入路径
px.convertFile({ output: 'b.css' })
// @ts-expect-error 目录转换需要输入路径
px.convertDirectory({})
// @ts-expect-error keepSmall 必须是布尔值
px.convert(css, { keepSmall: 'false' })
// @ts-expect-error Vite 插件专用选项
px.convert(css, { exclude: 'vendor/**' })
// @ts-expect-error 插件和 Node.js 入口只接受支持的目标单位
plugin({ unit: 'em' })
