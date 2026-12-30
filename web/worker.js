import { convertWithStats } from '../src/converter.js'

self.onmessage = ({ data: { id, source, options } }) => {
    try {
        // 单值按 width 换算，混合模式也按宽度试算。
        const single = /^([+-]?(?:\d*\.)?\d+)(?:px)?$/i.exec(source.trim())
        const prefix = 'width:'
        const input = single ? prefix + single[1] + 'px' : source
        const warnings = { UNSUPPORTED_PERCENTAGE: 0, ROUNDED_TO_ZERO: 0 }
        const { css, count } = convertWithStats(input, {
            ...options,
            onWarning({ code }) { warnings[code]++ }
        })
        // 混合模式下每条声明可能采用不同单位，不能用同一条参考式概括。
        const example = single || !options.mixed ? convertWithStats(prefix + '100px', options) : null
        const formula = example?.count ? '100px ≈ ' + example.css.slice(prefix.length) : ''
        self.postMessage({ id, css: single ? css.slice(prefix.length) : css, count, formula, warnings })
    } catch (error) {
        const { line, column, reason, message } = error
        self.postMessage({ id, error: { line, column, message: reason || message } })
    }
}
