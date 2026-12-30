const test = require('node:test')
const assert = require('node:assert/strict')
const postcss = require('postcss')
const { convert, preview, convertRoot, resolveOptions } = require('../src/converter')

const design = { width: 375, height: 812, base: 16, precision: 2, trimZeros: true }

test('内置混合模式按声明分配单位，保留边框和阴影，未匹配项沿用全局单位', () => {
    const unchanged = 'border:2px solid;border-radius:8px;box-shadow:0 4px 12px;text-shadow:2px 4px'
    const css = '.card{width:75px;height:150px;font-size:16px;gap:8px;' + unchanged + '}'
    const result = preview(css, { ...design, mixed: true, unit: 'rem' })
    assert.equal(result.css, '.card{width:20vw;height:18.47vh;font-size:1rem;gap:0.5rem;' + unchanged + '}')
    assert.equal(result.count, 4)
    assert.deepEqual(result.changes.map(c => [c.unit, c.rule]), [
        ['vw', 'mixed:width'], ['vh', 'mixed:height'], ['rem', 'mixed:font-size'], [undefined, undefined]
    ])
    assert.deepEqual(result.warnings, [])
    const other = 'a{max-width:75px;min-height:203px;top:203px;right:75px;bottom:203px;left:75px;' +
        'margin-top:75px;padding:75px -75px}'
    assert.equal(convert(other, { ...design, mixed: true, unit: 'rem' }),
        other.replaceAll('75px', '20vw').replaceAll('203px', '25vh'))
})

test('未开启规则时保持原有预览结构，单独提供自定义规则也会启用混合输出', () => {
    const input = 'width:192px'
    const base = preview(input)
    assert.deepEqual(base.changes, [
        { property: 'width', before: '192px', after: '10.0000vw', line: 1, column: 7 }
    ])
    for (const options of [{}, { mixed: false }, { rules: {} }, { rules: [] }]) {
        assert.equal(resolveOptions(options).mixed, false)
        assert.deepEqual(preview(input, options), base)
    }
    const options = { rules: { width: 'rem' } }
    assert.equal(resolveOptions(options).mixed, true)
    assert.equal(convert(input, options), 'width:12.0000rem')
    assert.equal(convert(input), base.css)
})

test('映射优先级依次为精确属性、首条通配、内置预设、默认值，false 不回退', () => {
    const rules = { 'm*': 'rem', 'margin*': 'vh', 'Margin-Top': false, 'border-*': 'rem', 'font-*': 'vw' }
    const source = 'a{MARGIN:16px 32px;MARGIN-TOP:8px;border-radius:16px;font-size:75px;top:203px}'
    const result = preview(source, { ...design, mixed: true, rules })
    assert.equal(result.css, 'a{MARGIN:1rem 2rem;MARGIN-TOP:8px;border-radius:1rem;font-size:20vw;top:25vh}')
    assert.deepEqual(result.changes.map(c => c.rule), ['m*', 'm*', 'border-*', 'font-*', 'mixed:top'])
    assert.equal(convert('a{width:75px;left:75px}', { ...design, rules: { '*': false, width: 'vw' } }),
        'a{width:20vw;left:75px}')
})

test('CSS 自定义属性精确与通配匹配都区分大小写', () => {
    const css = ':root{--Gap:16px;--gap:16px;--themeGap:16px;--themegap:16px}'
    const options = { ...design, rules: { '--Gap': 'rem', '*Gap': 'vh', '*': false } }
    assert.equal(convert(css, options), ':root{--Gap:1rem;--gap:16px;--themeGap:1.97vh;--themegap:16px}')
})

test('数组以第一条为准，查找最近样式规则，分组选择器任一匹配即可', () => {
    const rules = [
        { property: ['width', 'margin*'], selector: ['.hero-*', '.card'], unit: 'rem' },
        { property: '*', selector: '.card', unit: false },
        { property: 'width', unit: 'vw' },
        { property: 'margin-top', unit: 'vh' }
    ]
    const css = '.a,.card{@media screen{width:16px;height:16px}.inner{width:75px}}' +
        '.hero-x{margin-top:16px}.Hero-x{margin-top:203px}'
    const result = preview(css, { ...design, mixed: true, rules })
    assert.equal(result.css, '.a,.card{@media screen{width:1rem;height:16px}.inner{width:20vw}}' +
        '.hero-x{margin-top:1rem}.Hero-x{margin-top:25vh}')
    assert.deepEqual(result.changes.map(c => c.rule), ['rules[0]', 'rules[2]', 'rules[0]', 'rules[3]'])
    assert.equal(convert('width:75px', { ...design, rules }), 'width:20vw')
})

test('局部阈值、精度、参考尺寸仅影响命中声明，忽略项不参与规则', () => {
    const settings = {
        ...design, minPx: 4, ignoreProperties: ['top'], ignoreSelectors: '.safe',
        rules: {
            'font-size': { unit: 'rem', precision: 3, keepSmall: false, minPx: 1, maxPx: 8, base: 8 },
            width: { unit: 'dvw', width: 300, trimZeros: false },
            height: { unit: 'svh', height: 600 },
            top: 'rem', left: 'rem'
        }
    }
    const css = '.safe{width:60px}a{top:16px;/* px-to-units-ignore-next */left:16px;' +
        'font-size:clamp(1px,8px,16px);width:calc(100% - 60px);height:60px;padding:3px 75px}'
    const result = preview(css, settings)
    assert.equal(result.css, '.safe{width:60px}a{top:16px;/* px-to-units-ignore-next */left:16px;' +
        'font-size:clamp(0.125rem,1rem,16px);width:calc(100% - 20.00dvw);height:10svh;padding:3px 20vw}')
    assert.equal(result.count, 5)
})

test('百分比与舍入保护使用命中规则的上下文、参考值及原始位置', () => {
    const css = 'a{width:75px;height:75px;top:2px;left:2px;transform:translateX(75px) translateZ(75px)}'
    const options = { ...design, unit: 'rem', rules: {
        width: { unit: '%', percentBase: 300 }, height: { unit: '%', strictPercent: true, width: 600 },
        top: { unit: 'vh', precision: 0 }, transform: '%'
    } }
    const root = postcss.parse(css)
    const edits = []
    const skipped = []
    convertRoot(root, resolveOptions(options),
        (decl, token, after, info) => edits.push(info),
        (decl, token, warning, index, info) => skipped.push([warning.code, warning.unit, info]))
    assert.equal(root.toString(), 'a{width:25%;height:75px;top:2px;left:0.13rem;transform:translateX(20%) translateZ(75px)}')
    assert.deepEqual(edits, [
        { unit: '%', reference: 300, rule: 'width' },
        { unit: 'rem', reference: 16 },
        { unit: '%', reference: 375, rule: 'transform' }
    ])
    assert.deepEqual(skipped, [
        ['UNSUPPORTED_PERCENTAGE', '%', { unit: '%', reference: 600, rule: 'height' }],
        ['ROUNDED_TO_ZERO', 'vh', { unit: 'vh', reference: 812, rule: 'top' }],
        ['UNSUPPORTED_PERCENTAGE', '%', { unit: '%', reference: 375, rule: 'transform' }]
    ])
    const warnings = preview(css, options).warnings
    assert.match(warnings[0].message, /600px/)
    assert.deepEqual(warnings.map(w => w.column), [css.indexOf('height:') + 8, css.indexOf('2px') + 1, css.lastIndexOf('75px') + 1])
})

test('规则在解析 CSS 前校验，错误会指出无效的属性或数组项', () => {
    assert.throws(() => convert('', { mixed: 'true' }), /mixed/)
    for (const rules of [null, true, 'vw', 42, new Date(), { ' ': 'vw' }, { width: 'rem', WIDTH: false }]) {
        assert.throws(() => convert('', { rules }), /rules/)
    }
    for (const width of [
        'em', true, null, undefined, 0, {}, [], { unit: 'vw', divider: 20 }, { unit: false, precision: 3 },
        { unit: 'vh', height: 0 }, { unit: '%', strictPercent: 1 }, { unit: 'rem', minPx: 8, maxPx: 4 }
    ]) assert.throws(() => convert('', { rules: { width } }), /width/)
    for (const rule of [
        null, 'vw', {}, { unit: 'vw' }, { property: '', unit: 'vw' }, { property: [], unit: 'rem' },
        { property: 'width', selector: [], unit: 'vw' }, { property: ['width', 4], unit: 'rem' },
        { property: 'width', selector: '.a', unit: 'vw', noSuchOption: true }
    ]) assert.throws(() => convert('', { rules: [rule] }), /rules\[0\]/)
})
