import { convert, convertWithStats } from '../src/converter.js'

self.onmessage = ({ data: { id, source, options } }) => {
    try {
        // 单个尺寸临时包装为 CSS 声明，和整段样式共用同一套规则。
        const single = /^([+-]?(?:\d*\.)?\d+)(?:px)?$/i.exec(source.trim())
        const input = single ? 'x:' + single[1] + 'px' : source
        const { css, count } = convertWithStats(input, options)
        const formula = '100px ≈ ' + convert('x:100px', options).slice(2)
        self.postMessage({ id, css: single ? css.slice(2) : css, count, formula })
    } catch (error) {
        const { line, column, reason, message } = error
        self.postMessage({ id, error: { line, column, message: reason || message } })
    }
}
