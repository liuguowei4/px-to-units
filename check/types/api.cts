import px = require('px-to-units')
import plugin = require('px-to-units/vite')

const css: string = px.convert('a { width: 20px }', { replace: '%', divisor: '375' })
const file: Promise<string> = px.convertFile({ path: 'a.css', output: 'b.css', base: 16, unit: 'rem' })
const files: Promise<string[]> = px.convertDirectory({ path: 'src', keepSmall: false })

const unit: plugin.Unit = 'svmin'
const options: plugin.Options = { unit, include: ['src/**', /theme\.css$/], exclude: '**/vendor/**' }
plugin(options)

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
