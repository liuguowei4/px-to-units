const postcss = require('postcss')
const { tokenize, TokenType } = require('@csstools/css-tokenizer')

function parseNumber(value) {
    return typeof value === 'string' && value.trim() ? Number(value) : value
}

function positive(value, name) {
    const result = parseNumber(value)
    if (!Number.isFinite(result) || result <= 0) {
        throw new RangeError(`${name} 必须是大于 0 的有限数值`)
    }
    return result
}

function resolveOptions(options) {
    const { replace = 'vw', unit = replace, divisor, precision: digits = 4, keepSmall = true } = options
    if (typeof unit !== 'string' || !/^(?:[sld]?v(?:w|h|i|b|min|max)|rem|%)$/i.test(unit)) {
        throw new TypeError('unit / replace 必须是视口单位、rem 或 %')
    }
    const precision = parseNumber(digits)
    if (!Number.isInteger(precision) || precision < 0 || precision > 10) {
        throw new RangeError('precision 必须是 0 到 10 之间的整数')
    }
    if (typeof keepSmall !== 'boolean') {
        throw new TypeError('keepSmall 必须是布尔值')
    }

    // v1.1 中 divisor 是所有视口单位共用的设计尺寸。
    const legacy = divisor === undefined ? undefined : positive(divisor, 'divisor')
    const legacyUnit = options.unit === undefined && options.replace !== undefined
    const { width = legacy ?? 1920, height = legacy ?? (legacyUnit ? 1920 : 1080), base = 16 } = options
    const w = positive(width, 'width')
    const h = positive(height, 'height')
    const font = positive(base, 'base')
    const target = unit.toLowerCase()
    const sizes = { vw: w, vi: w, vh: h, vb: h, vmin: Math.min(w, h), vmax: Math.max(w, h), '%': w, rem: font }
    const reference = sizes[target.replace(/^[sld](?=v)/, '')]
    return { unit: target, reference, precision, keepSmall }
}

function convertRoot(root, { reference, unit, precision, keepSmall = true }, onChange) {
    const threshold = keepSmall ? 1 : 0
    let count = 0
    function convertToken(token, decl) {
        const [type, raw, , , data] = token
        if (type !== TokenType.Dimension || data.unit.toLowerCase() !== 'px' || Math.abs(data.value) <= threshold) {
            return raw
        }

        const result = data.value / reference * (unit === 'rem' ? 1 : 100)
        if (!Number.isFinite(result)) {
            throw new RangeError(`转换结果超出数值范围：${raw}`)
        }
        // 例如 20px+30px 中的正号也起到分隔两个尺寸的作用。
        const plus = data.signCharacter === '+' ? '+' : ''
        count++
        const value = `${plus}${result.toFixed(precision)}${unit}`
        onChange?.(decl, token, value)
        return value
    }

    root.walkDecls(decl => {
        // PostCSS 的标准化值可能丢失行内注释，优先使用原文。
        const raw = decl.raws.value?.raw ?? decl.value
        decl.value = tokenize({ css: raw }).map(token => convertToken(token, decl)).join('')
    })
    return { root, count }
}

function parseAndConvert(css, settings, from) {
    return convertRoot(postcss.parse(css, { map: false, from }), settings)
}

function convertCss(css, settings, from) {
    return parseAndConvert(css, settings, from).root.toString()
}

function convertWithStats(css, options = {}) {
    const { root, count } = parseAndConvert(css, resolveOptions(options))
    return { css: root.toString(), count }
}

function convert(css, options = {}) {
    return convertWithStats(css, options).css
}

module.exports = { convert, convertWithStats, convertCss, resolveOptions, parseAndConvert, convertRoot }
