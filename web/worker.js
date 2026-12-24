import { convertWithStats } from '../src/converter.js'

self.onmessage = ({ data: { id, source, options } }) => {
    try {
        // 单值试算按设计稿宽度计算百分比，独立于用户的 CSS 属性。
        const single = /^([+-]?(?:\d*\.)?\d+)(?:px)?$/i.exec(source.trim())
        const prefix = 'width:'
        const input = single ? prefix + single[1] + 'px' : source
        const warnings = { UNSUPPORTED_PERCENTAGE: 0, ROUNDED_TO_ZERO: 0 }
        const { css, count } = convertWithStats(input, {
            ...options,
            onWarning({ code }) { warnings[code]++ }
        })
        const example = convertWithStats(prefix + '100px', options)
        const formula = example.count ? '100px ≈ ' + example.css.slice(prefix.length) : ''
        self.postMessage({ id, css: single ? css.slice(prefix.length) : css, count, formula, warnings })
    } catch (error) {
        const { line, column, reason, message } = error
        self.postMessage({ id, error: { line, column, message: reason || message } })
    }
}
