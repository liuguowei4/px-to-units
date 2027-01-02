const { matcher } = require('./ignore')

const preset = {
    width: 'vw', 'min-width': 'vw', 'max-width': 'vw', left: 'vw', right: 'vw',
    'margin*': 'vw', 'padding*': 'vw',
    height: 'vh', 'min-height': 'vh', 'max-height': 'vh', top: 'vh', bottom: 'vh',
    'font-size': 'rem',
    'border*': false, 'box-shadow': false, 'text-shadow': false
}

const enhanced = {
    ...preset,
    font: 'rem', 'line-height': 'rem', 'letter-spacing': 'rem', 'word-spacing': 'rem',
    'inline-size': 'vw', 'min-inline-size': 'vw', 'max-inline-size': 'vw',
    'block-size': 'vh', 'min-block-size': 'vh', 'max-block-size': 'vh'
}

const ruleKeys = new Set([
    'unit', 'width', 'height', 'base', 'precision', 'keepSmall', 'trimZeros',
    'strictPercent', 'percentBase', 'minPx', 'maxPx'
])

function isRecord(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const proto = Object.getPrototypeOf(value)
    return proto === null || Object.getPrototypeOf(proto) === null
}

// 仅初始化时校验和计算。显式保留也要带上规则名，方便诊断。
function action(value, rule, resolve) {
    const options = typeof value === 'string' || value === false ? { unit: value } : value
    if (!isRecord(options) || !Object.hasOwn(options, 'unit') || options.unit === undefined) {
        throw new TypeError(`rules 中的 ${rule} 需要指定 unit 或 false`)
    }
    for (const key of Object.keys(options)) {
        if (!ruleKeys.has(key)) throw new TypeError(`rules 中的 ${rule} 不支持选项 ${key}`)
    }
    if (options.unit === false) {
        if (Object.keys(options).length !== 1) throw new TypeError(`rules 中的 ${rule} 已禁用，不能同时指定换算参数`)
        return { unit: false, rule }
    }
    try {
        return { ...resolve(options), rule }
    } catch (error) {
        error.message = `rules 中的 ${rule} 配置无效，${error.message}`
        throw error
    }
}

function canonical(prop) {
    return prop.startsWith('--') ? prop : prop.toLowerCase()
}

// 映射按精确属性优先，通配模式按声明顺序匹配。
function compileMap(map, resolve, prefix = '') {
    const exact = new Map()
    const patterns = []
    for (const [key, value] of Object.entries(map)) {
        const pattern = key.trim()
        if (!pattern) throw new TypeError('rules 中的属性名不能为空')
        const target = action(value, prefix + pattern, resolve)
        if (pattern.includes('*')) {
            patterns.push({ matches: matcher(pattern, 'rules', true), target })
        } else {
            const prop = canonical(pattern)
            if (exact.has(prop)) throw new TypeError(`rules 中存在重复属性 ${prop}`)
            exact.set(prop, target)
        }
    }
    if (!exact.size && !patterns.length) return
    return decl => exact.get(canonical(decl.prop)) ?? patterns.find(item => item.matches(decl.prop))?.target
}

function nearestSelectors(decl) {
    for (let node = decl.parent; node; node = node.parent) {
        if (node.type === 'rule') return node.selectors
    }
    return []
}

// 列表严格按书写顺序匹配，包括精确属性和带选择器的规则。
function compileList(list, resolve) {
    if (!list.length) return
    const entries = Array.from(list, (item, index) => {
        const rule = `rules[${index}]`
        if (!isRecord(item)) throw new TypeError(`${rule} 必须是规则对象`)
        const { property, selector, ...options } = item
        const matches = matcher(property, `${rule}.property`, true)
        if (!matches) throw new TypeError(`${rule}.property 不能为空`)
        const within = matcher(selector, `${rule}.selector`)
        if (selector !== undefined && !within) throw new TypeError(`${rule}.selector 不能为空`)
        return { matches, within, target: action(options, rule, resolve) }
    })
    return decl => {
        let selectors
        for (const { matches, within, target } of entries) {
            if (!matches(decl.prop)) continue
            if (!within || (selectors ??= nearestSelectors(decl)).some(within)) return target
        }
    }
}

function compileRules({ mixed = false, rules }, resolve) {
    if (typeof mixed !== 'boolean' && mixed !== 'enhanced') throw new TypeError('mixed 必须是布尔值或 "enhanced"')
    let custom
    if (rules !== undefined) {
        if (Array.isArray(rules)) custom = compileList(rules, resolve)
        else if (isRecord(rules)) custom = compileMap(rules, resolve)
        else throw new TypeError('rules 必须是属性映射或规则数组')
    }
    if (!mixed) return custom
    const defaults = mixed === 'enhanced'
        ? compileMap(enhanced, resolve, 'enhanced:')
        : compileMap(preset, resolve, 'mixed:')
    return custom ? decl => custom(decl) ?? defaults(decl) : defaults
}

module.exports = { compileRules }
