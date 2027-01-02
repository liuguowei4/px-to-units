const postcss = require('postcss')
const { tokenizer, TokenType } = require('@csstools/css-tokenizer')
const { percentageGuard } = require('./percentage')
const { resolveIgnore, walkDeclarations } = require('./ignore')
const { compileRules } = require('./rules')
const { compileAxes } = require('./axes')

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

function resolveConversion(options, overrides) {
    const legacyUnit = options.unit === undefined && options.replace !== undefined
    if (overrides) options = { ...options, ...overrides }
    const { replace = 'vw', unit = replace, divisor, precision: digits = 4, keepSmall = true } = options
    const { trimZeros = false, strictPercent = false } = options
    if (typeof unit !== 'string' || !/^(?:[sld]?v(?:w|h|i|b|min|max)|rem|%)$/i.test(unit)) {
        throw new TypeError('unit / replace 必须是视口单位、rem 或 %')
    }
    const precision = parseNumber(digits)
    if (!Number.isInteger(precision) || precision < 0 || precision > 10) {
        throw new RangeError('precision 必须是 0 到 10 之间的整数')
    }
    for (const [key, value] of Object.entries({ keepSmall, trimZeros, strictPercent })) {
        if (typeof value !== 'boolean') throw new TypeError(`${key} 必须是布尔值`)
    }
    const minPx = options.minPx === undefined ? 0 : parseNumber(options.minPx)
    const maxPx = options.maxPx === undefined ? Infinity : positive(options.maxPx, 'maxPx')
    if (!Number.isFinite(minPx) || minPx < 0 || minPx > maxPx) {
        throw new RangeError('minPx 必须是非负有限数值，且不能大于 maxPx')
    }
    // v1.1 中 divisor 是所有视口单位共用的设计尺寸。
    const legacy = divisor === undefined ? undefined : positive(divisor, 'divisor')
    const { width = legacy ?? 1920, height = legacy ?? (legacyUnit ? 1920 : 1080), base = 16 } = options
    const w = positive(width, 'width')
    const h = positive(height, 'height')
    const font = positive(base, 'base')
    const percent = options.percentBase === undefined ? w : positive(options.percentBase, 'percentBase')
    const target = unit.toLowerCase()
    const sizes = { vw: w, vi: w, vh: h, vb: h, vmin: Math.min(w, h), vmax: Math.max(w, h), '%': percent, rem: font }
    const reference = sizes[target.replace(/^[sld](?=v)/, '')]
    return { unit: target, reference, precision, keepSmall, trimZeros, strictPercent, minPx, maxPx }
}

function resolveOptions(options) {
    const defaults = resolveConversion(options)
    const { onWarning } = options
    if (onWarning !== undefined && typeof onWarning !== 'function') {
        throw new TypeError('onWarning 必须是函数')
    }
    const resolve = overrides => resolveConversion(options, overrides)
    const matchRule = compileRules(options, resolve)
    const axes = options.mixed === 'enhanced' ? compileAxes(resolve) : undefined
    return { ...defaults, mixed: !!matchRule, matchRule, axes, ignore: resolveIgnore(options), onWarning }
}

function conversionInfo({ unit, reference, rule }) {
    return rule ? { unit, reference, rule } : { unit, reference }
}

function valueIndex(decl, offset) {
    // PostCSS 将旧式 _ 和 * 前缀移入 raws.before，偏移量仍从前缀算起。
    const prefix = /[_*]$/.test(decl.raws.before) ? 1 : 0
    return prefix + decl.prop.length + (decl.raws.between?.length ?? 1) + offset
}

function location(decl, index) {
    // 其他 PostCSS 插件可能动态创建没有源文件或起始偏移的声明。
    const { input, start } = decl.source ?? {}
    if (input?.fromOffset && start?.offset !== undefined) {
        const { line, col } = input.fromOffset(start.offset + index)
        return { line, column: col }
    }
    return { line: start?.line ?? 1, column: start?.column ?? 1 }
}

function convertRoot(root, settings, onChange, onSkip) {
    const { matchRule, ignore, onWarning, decisions } = settings
    let count = 0

    function record(decl, token, target, reason, after = token[1]) {
        const item = {
            property: decl.prop, before: token[1], after, reason,
            ...location(decl, valueIndex(decl, token[2]))
        }
        if (target?.rule) item.rule = target.rule
        if (target?.unit) {
            item.unit = target.unit
            item.reference = target.reference
        }
        decisions.push(item)
    }

    function preserve(decl, token, code, target) {
        if (decisions) record(decl, token, target, code)
        const [, value, offset] = token
        if (!onWarning && !onSkip) return value
        const { unit, strictPercent, reference } = target
        const property = decl.prop
        const index = valueIndex(decl, offset)
        const message = code === 'ROUNDED_TO_ZERO'
            ? `${property} 中的 ${value} 会舍入为零，已保留原值。请提高小数精度。`
            : strictPercent
                ? `${property} 中的 ${value} 无法确认以参考宽度 ${reference}px 换算为百分比，严格模式已保留原值。`
                : `${property} 中的 ${value} 未参与百分比换算，已保留原值。`
        const warning = { code, message, property, value, unit, ...location(decl, index) }
        const file = decl.source?.input?.file
        if (file) warning.file = file
        onWarning?.(warning)
        onSkip?.(decl, token, warning, index, conversionInfo(target))
        return value
    }

    function convertToken(token, decl, allowed, target, ignored) {
        const [type, raw, , , data] = token
        if (type !== TokenType.Dimension || data.unit.toLowerCase() !== 'px') return raw
        if (ignored || target.unit === false) {
            if (decisions) record(decl, token, ignored ? undefined : target, ignored || 'RULE_DISABLED')
            return raw
        }
        const { reference, unit, precision, keepSmall = true, trimZeros, minPx, maxPx } = target
        const size = Math.abs(data.value)
        if (size <= (keepSmall ? 1 : 0) || size < minPx || size > maxPx) {
            if (decisions) {
                const reason = size === 0 ? 'ZERO' : keepSmall && size <= 1 ? 'KEEP_SMALL'
                    : size < minPx ? 'BELOW_MIN' : 'ABOVE_MAX'
                record(decl, token, target, reason)
            }
            return raw
        }
        if (allowed === false) return preserve(decl, token, 'UNSUPPORTED_PERCENTAGE', target)

        const result = data.value / reference * (unit === 'rem' ? 1 : 100)
        if (!Number.isFinite(result)) {
            throw new RangeError(`转换结果超出数值范围：${raw}`)
        }
        let rounded = result.toFixed(precision)
        if (Number(rounded) === 0) return preserve(decl, token, 'ROUNDED_TO_ZERO', target)
        // 只修剪小数部分。保留整数末尾的零和大数的指数。
        if (trimZeros && rounded.includes('.') && !rounded.includes('e')) {
            rounded = rounded.replace(/\.?0+$/, '')
        }
        // 例如 20px+30px 中的正号也起到分隔两个尺寸的作用。
        const plus = data.signCharacter === '+' ? '+' : ''
        count++
        const value = `${plus}${rounded}${unit}`
        if (decisions) record(decl, token, target, 'CONVERTED', value)
        onChange?.(decl, token, value, conversionInfo(target))
        return value
    }

    walkDeclarations(root, ignore, (decl, ignored) => {
        // 保留行内注释，但不能用旧原文覆盖上游插件已经修改的值。
        const original = decl.raws.value
        const raw = original && original.value === decl.value ? original.raw : decl.value
        // 包含转义的尺寸也可能表示 px，不能直接跳过。
        if (!/px|\\/i.test(raw)) return
        const rule = ignored ? undefined : matchRule?.(decl)
        if (rule?.unit === false && !decisions) return
        const target = rule ?? settings
        const axis = !ignored && !rule ? settings.axes?.(decl.prop) : undefined
        const allowed = target.unit === '%' ? percentageGuard(decl.prop, target.strictPercent) : undefined
        const tokens = tokenizer({ css: raw })
        let output = ''
        let start = 0
        while (!tokens.endOfFile()) {
            const token = tokens.nextToken()
            const active = axis?.(token) ?? target
            const permitted = allowed?.(token)
            const value = convertToken(token, decl, active.unit === '%' ? permitted : undefined, active, ignored)
            if (value === token[1]) continue
            output += raw.slice(start, token[2]) + value
            start = token[3] + 1
        }
        if (start) decl.value = output + raw.slice(start)
    }, !!decisions)
    return { root, count }
}

function parseAndConvert(css, settings, from, onChange) {
    const root = postcss.parse(css, { map: false, from })
    if (!/px|\\/i.test(css)) return { root, count: 0 }
    return convertRoot(root, settings, onChange)
}

function convertResolved(css, settings, from, onChange) {
    const { root, count } = parseAndConvert(css, settings, from, onChange)
    return { css: count ? root.toString() : css.toString(), count }
}

function convertCss(css, settings, from) {
    return convertResolved(css, settings, from).css
}

function convertWithStats(css, options = {}) {
    return convertResolved(css, resolveOptions(options))
}

function previewResolved(css, settings, explain = false) {
    const warnings = []
    const changes = []
    const decisions = explain ? [] : undefined
    const onWarning = warning => {
        warnings.push(warning)
        settings.onWarning?.(warning)
    }
    const result = convertResolved(css, { ...settings, onWarning, decisions }, undefined, (decl, token, after, { unit, rule }) => {
        const position = location(decl, valueIndex(decl, token[2]))
        const change = { property: decl.prop, before: token[1], after, ...position }
        if (rule) Object.assign(change, { unit, rule })
        changes.push(change)
    })
    const report = { ...result, changes, warnings }
    if (decisions) report.decisions = decisions
    return report
}

function preview(css, options = {}) {
    return previewResolved(css, resolveOptions(options))
}

function convert(css, options = {}) {
    return convertWithStats(css, options).css
}

module.exports = { convert, preview, previewResolved, convertWithStats, convertCss, convertResolved, resolveOptions, parseAndConvert, convertRoot }
