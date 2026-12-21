const test = require('node:test')
const assert = require('node:assert/strict')
const { convert } = require('../src/converter')
const { analyze, selectEdits } = require('../vscode/core')

test('VS Code 只定位声明中的尺寸，保护选择器、媒体条件、字符串、注释和 URL', () => {
    const css = '@media (min-width: 600px) { .icon-32px {\r\n' +
        '  --pad-32px: 16px; &::after { content: "16px"; background: url(32px) 64px 0;\r\n' +
        '  width: calc(100% - var(--pad-32px, /* 24px */ 24px)); border: 1px solid; } } }'
    const options = { unit: 'rem', base: 16, precision: 2 }
    const items = analyze(css, options)
    assert.deepEqual(items.map(item => item.raw), ['16px', '64px', '24px'])
    assert.deepEqual(items.map(item => item.value), ['1.00rem', '4.00rem', '1.50rem'])
    const result = items.reduceRight((text, { start, end, raw, value }) => {
        assert.equal(css.slice(start, end), raw)
        return text.slice(0, start) + value + text.slice(end)
    }, css)
    assert.equal(result, convert(css, options))
})

test('VS Code 偏移为 UTF-16，保留 BOM、CRLF、表情、属性前缀和声明内空白', () => {
    const css = '\uFEFF.图标 { _margin /**/:\r\n  /* 尺寸 */ -12.5PX !important; *padding: 32px;\r\n' +
        '  --size: "📐" /* 16px */\r\n\t16px; }'
    const expected = (raw, value) => {
        const start = css.lastIndexOf(raw)
        return { start, end: start + raw.length, raw, value }
    }
    assert.deepEqual(analyze(css, { width: 400, precision: 3 }), [
        expected('-12.5PX', '-3.125vw'), expected('32px', '8.000vw'), expected('16px', '4.000vw')
    ])
})

test('VS Code 复用换算设置，关闭保留细线后仍跳过零值', () => {
    const css = 'margin: -.5px 1px 0px -0.0px;'
    assert.deepEqual(analyze(css), [])
    const items = analyze(css, { unit: 'dvh', height: 500, precision: 1, keepSmall: false })
    assert.deepEqual(items.map(item => item.value), ['-0.1dvh', '0.2dvh'])
    assert.throws(() => analyze(css, { precision: 11 }), /precision/)
    assert.throws(() => analyze('.a { margin: 24px;'), { name: 'CssSyntaxError' })
})

test('VS Code 多选时仅转换完整选中的尺寸，合并重复命中，忽略空选区', () => {
    const items = analyze('margin: 10px -20px 30px 40px')
    const [a, b, c, d] = items
    assert.deepEqual(selectEdits(items, [
        { start: a.start + 1, end: c.end - 1 },
        { start: b.start, end: b.end },
        { start: c.start, end: c.start },
        { start: d.start, end: d.end }
    ]), [b, d])
    assert.deepEqual(selectEdits(items, [
        { start: b.start, end: b.start + 1 },
        { start: b.start + 1, end: b.end }
    ]), [])
})

test('VS Code 光标可放在尺寸内或末尾，紧邻尺寸交界处匹配右侧', () => {
    const items = analyze('margin: 20px+30px 40px')
    const [a, b, c] = items
    const cursor = start => ({ start, end: start })
    assert.deepEqual(selectEdits(items, [cursor(a.end)]), [b])
    assert.deepEqual(selectEdits(items, [cursor(c.end), cursor(a.start), cursor(a.start + 1)]), [a, c])
    assert.deepEqual(selectEdits(items, [cursor(0)]), [])
    assert.deepEqual(selectEdits(items, []), [])
})
