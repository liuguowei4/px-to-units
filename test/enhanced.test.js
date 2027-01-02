const test = require('node:test')
const assert = require('node:assert/strict')
const postcss = require('postcss')
const { convert, explain, preview, createConverter } = require('px-to-units')
const vite = require('px-to-units/vite')
const plugin = require('px-to-units/postcss')

const options = { config: false, mixed: 'enhanced', width: 375, height: 800, trimZeros: true, precision: 2 }

test('增强排版兼顾字体简写、无单位行高、大小写、负字距和变量，经典模式不变', () => {
    const css = '.a{font-size:16px;line-height:24px;letter-spacing:-2px;word-spacing:4px}' +
        '.b{FONT:italic 700 16px/24px "12px";line-height:1.5;font-size:var(--size,16px)}'
    assert.equal(convert(css, options),
        '.a{font-size:1rem;line-height:1.5rem;letter-spacing:-0.13rem;word-spacing:0.25rem}' +
        '.b{FONT:italic 700 1rem/1.5rem "12px";line-height:1.5;font-size:var(--size,1rem)}')
    assert.equal(convert(css, { ...options, mixed: true }),
        '.a{font-size:1rem;line-height:6.4vw;letter-spacing:-0.53vw;word-spacing:1.07vw}' +
        '.b{FONT:italic 700 4.27vw/6.4vw "12px";line-height:1.5;font-size:var(--size,1rem)}')
    assert.equal(convert('a{font:16px/1.25 sans-serif;line-height:120%}', { ...options, base: 20 }),
        'a{font:0.8rem/1.25 sans-serif;line-height:120%}')
})

test('增强模式按水平书写处理逻辑尺寸，保护阴影，其他属性沿用全局回退单位', () => {
    const source = 'a{inline-size:75px;min-inline-size:75px;max-inline-size:75px;' +
        'block-size:120px;min-block-size:120px;max-block-size:120px;gap:16px;' +
        'filter:blur(8px) drop-shadow(0 4px var(--blur,12px)) blur(4px);border:2px solid}'
    const report = explain(source, { ...options, unit: 'rem' })
    assert.equal(report.css, 'a{inline-size:20vw;min-inline-size:20vw;max-inline-size:20vw;' +
        'block-size:15vh;min-block-size:15vh;max-block-size:15vh;gap:1rem;' +
        'filter:blur(0.5rem) drop-shadow(0 4px var(--blur,12px)) blur(0.25rem);border:2px solid}')
    assert.equal(report.decisions.filter(d => d.rule === 'enhanced:drop-shadow').length, 2)
    assert.equal(report.decisions.at(-1).rule, 'enhanced:border*')
})

test('同一声明分别跟踪 X/Y/Z 平移，嵌套函数内的逗号和空白不改变轴', () => {
    const css = 'a{transform:translate3d(clamp(0px, 75px, 100%),var(--y,80px),8px) ' +
        'translateX(75px) translateY(-80px) translateZ(16px) perspective(32px) ' +
        'TRANSLATE(calc(100% - 15px), max(80px, 160px));' +
        'translate:calc(75px + 15px) /* 44px */ var(--a,80px) 12px;translate:0 80px;translate:10% 80px}'
    const result = explain(css, { ...options, unit: 'rem' })
    assert.equal(result.css, 'a{transform:translate3d(clamp(0px, 20vw, 100%),var(--y,10vh),8px) ' +
        'translateX(20vw) translateY(-10vh) translateZ(16px) perspective(2rem) ' +
        'TRANSLATE(calc(100% - 4vw), max(10vh, 20vh));' +
        'translate:calc(20vw + 4vw) /* 44px */ var(--a,10vh) 12px;translate:0 10vh;translate:10% 10vh}')
    assert.deepEqual(result.changes.slice(0, 2).map(c => c.rule), ['enhanced:translateX', 'enhanced:translateY'])
    assert.equal(result.decisions.filter(d => d.rule === 'enhanced:translateZ' && d.reason === 'RULE_DISABLED').length, 3)
    assert.equal(result.warnings.length, 0)
})

test('var 的回退值可以包含整条函数或多个平移分量，不影响下一个函数', () => {
    const css = 'a{transform:var(--t,translate3d(75px,80px,48px)) translate(var(--xy,15px,160px));' +
        'filter:var(--f,drop-shadow(2px 4px 8px #000)) blur(15px);translate:var(--offset,75px 80px 12px)}'
    assert.equal(convert(css, options),
        'a{transform:var(--t,translate3d(20vw,10vh,48px)) translate(var(--xy,4vw,20vh));' +
        'filter:var(--f,drop-shadow(2px 4px 8px #000)) blur(4vw);translate:var(--offset,20vw 10vh 12px)}')
    assert.equal(convert('a{transform:translate3d(var(--xy,75px,80px),48px);translate:var(--xy,75px 80px) 48px}', options),
        'a{transform:translate3d(var(--xy,20vw,10vh),48px);translate:var(--xy,20vw 10vh) 48px}')
})

test('增强按轴换算不受百分比回退的保护误伤，显式属性规则优先', () => {
    const css = '.a{transform:translate(75px,80px) translateZ(32px);line-height:24px;filter:drop-shadow(4px 8px)}'
    const opts = { ...options, unit: '%', strictPercent: true }
    assert.equal(convert(css, opts),
        '.a{transform:translate(20vw,10vh) translateZ(32px);line-height:1.5rem;filter:drop-shadow(4px 8px)}')
    const rules = { transform: 'rem', 'line-height': false, filter: 'rem' }
    assert.equal(convert(css, { ...opts, rules }),
        '.a{transform:translate(4.69rem,5rem) translateZ(2rem);line-height:24px;filter:drop-shadow(0.25rem 0.5rem)}')
})

test('Vite、PostCSS、Node 和复用实例产出相同增强结果', async () => {
    const css = '.card { width: 75px; height: 120px; font-size: 16px; line-height: 24px; border: 2px solid; }'
    const expected = '.card { width: 20vw; height: 15vh; font-size: 1rem; line-height: 1.5rem; border: 2px solid; }'
    assert.equal(vite(options).transform(css, '/src/card.css').code, expected)
    assert.equal((await postcss([plugin(options)]).process(css, { from: 'card.css' })).css, expected)
    const engine = createConverter(options)
    assert.equal(engine.convert(css), expected)
    assert.deepEqual(engine.preview(css), preview(css, options))
    assert.deepEqual(engine.explain(css), explain(css, options))
})

test('复用实例固定创建时的规则参数，每次调用的诊断与警告相互隔离', () => {
    const warnings = []
    const rule = { property: ['gap'], unit: 'rem', base: 20 }
    const engine = createConverter({ ...options, rules: [rule], precision: 0, onWarning: w => warnings.push(w) })
    rule.property[0] = 'margin'
    rule.base = 10
    const first = engine.explain('a{gap:20px;height:2px}')
    assert.equal(first.css, 'a{gap:1rem;height:2px}')
    assert.equal(first.warnings.length, 1)
    assert.equal(first.decisions.at(-1).reason, 'ROUNDED_TO_ZERO')
    assert.deepEqual(warnings, first.warnings)
    const second = engine.explain('b{gap:40px}')
    assert.equal(second.decisions.length, 1)
    assert.equal(second.warnings.length, 0)
    assert.equal(first.decisions.length, 2)
    assert.throws(() => createConverter({ mixed: 'smart' }), /mixed/)
})
