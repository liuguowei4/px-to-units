const postcss = require('postcss')
const { convertRoot, resolveOptions } = require('../src/converter')

function sourceOffset(value, offset) {
    const original = value?.scss ?? value?.less
    if (!original) return offset
    // 预处理器会把 // 注释改写成块注释，后续行的列号不变，起点需要按原文计算。
    const before = value.raw.slice(0, offset)
    let start = 0
    for (const char of before) {
        if (char === '\n') start = original.indexOf('\n', start) + 1
    }
    return start + before.length - before.lastIndexOf('\n') - 1
}

function analyze(css, options = {}, parse = postcss.parse) {
    const items = []
    const root = parse(css, { map: false })
    const settings = resolveOptions(options)
    function collect(decl, token, value, effective, warning) {
        const [, raw, offset] = token
        // PostCSS 去掉 BOM，并把旧式属性前缀 _ 和 * 移到 raws.before。
        const bom = decl.source.input.hasBOM ? 1 : 0
        const prefix = /[_*]$/.test(decl.raws.before) ? 1 : 0
        const propStart = decl.source.start.offset + bom + prefix
        const start = propStart + decl.prop.length + decl.raws.between.length + sourceOffset(decl.raws.value, offset)
        if (!css.startsWith(raw, start)) throw new Error('无法定位原始 CSS 尺寸')
        const item = { start, end: start + raw.length, raw, value }
        if (settings.mixed) {
            item.unit = effective.unit
            item.reference = effective.reference
            if (effective.rule) item.rule = effective.rule
        }
        if (warning) item.warning = warning
        items.push(item)
    }
    // 编辑器预览也需要定位被保留的值，切换单位后它们可能可以转换。
    const onSkip = options.includeSkipped
        ? (decl, token, warning, _index, effective) => collect(decl, token, token[1], effective, warning)
        : undefined
    convertRoot(root, settings, collect, onSkip)
    return items
}

function selectEdits(items, ranges) {
    const selections = ranges.filter(range => range.start < range.end)
    if (selections.length) {
        return items.filter(item => selections.some(range => range.start <= item.start && item.end <= range.end))
    }
    // 光标紧接 px 时也可转换，两个尺寸相邻时优先取光标右侧。
    return items.filter(({ start, end }, index) => ranges.some(({ start: cursor }) =>
        start <= cursor && (cursor < end || (cursor === end && items[index + 1]?.start !== end))
    ))
}

module.exports = { analyze, selectEdits }
