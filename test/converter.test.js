const test = require('node:test')
const assert = require('node:assert/strict')
const { convert } = require('..')
const { convertWithStats } = require('../src/converter')

test('默认按 1920 换算整数和正负小数，保留四位小数', () => {
    assert.equal(
        convert('.box { margin: 192px 12.5px -2.5px -96px; }'),
        '.box { margin: 10.0000vw 0.6510vw -0.1302vw -5.0000vw; }'
    )
})

test('绝对值不超过 1px 的尺寸保留原样', () => {
    const css = '.box { margin: 1px -1px 0.5px -.5px; padding: 0px; }'
    assert.equal(convert(css), css)
})

test('仅统计声明中实际换算的尺寸，每次调用独立计数', () => {
    const css = '.a-12px{margin:96px 1px -96PX; width:calc(100% - 48px); background:url(32px); content:"24px" /* 20px */}'
    const output = '.a-12px{margin:5.0000vw 1px -5.0000vw; width:calc(100% - 2.5000vw); background:url(32px); content:"24px" /* 20px */}'
    assert.deepEqual(convertWithStats(css), { css: output, count: 3 })
    assert.deepEqual(convertWithStats(output), { css: output, count: 0 })
})

test('keepSmall 关闭时换算所有非零 px，保留零值原文', () => {
    const css = '.a{margin:1px -1px .5px -.5px; padding:0px -0.0PX}'
    const options = { keepSmall: false, unit: 'rem', base: 10, precision: 2 }
    const output = '.a{margin:0.10rem -0.10rem 0.05rem -0.05rem; padding:0px -0.0PX}'
    assert.deepEqual(convertWithStats(css, { keepSmall: true }), { css, count: 0 })
    assert.deepEqual(convertWithStats(css, options), { css: output, count: 4 })
    assert.equal(convert(css, options), output)
    assert.throws(() => convert(css, { keepSmall: 'false' }), TypeError)
})

test('保留显式正号，避免相邻的尺寸拼成一个值', () => {
    assert.equal(convert('.a{margin:20px+30PX}'), '.a{margin:1.0417vw+1.5625vw}')
})

test('转换 calc 和 var 回退值中的尺寸', () => {
    assert.equal(
        convert('.box { width: calc(100% - var(--gap, 20px)); }'),
        '.box { width: calc(100% - var(--gap, 1.0417vw)); }'
    )
})

test('保留选择器、属性名、字符串和 URL', () => {
    const css = `.icon-16px::before {
    --gap-12px: 1em;
    content: "16px";
    background: url(logo-32px.png), url('logo-64px.png'), url(32px) 16px 0;
}`
    assert.equal(convert(css), css.replace('16px 0', '0.8333vw 0'))
})

test('只改媒体查询内的声明值，保留条件、行内注释与空白', () => {
    const css = '@media (min-width: 768px) {\r\n\t.box { padding:  48px /* 24px */ 1px; }\r\n}'
    assert.equal(convert(css), css.replace('48px', '2.5000vw'))
})

test('兼容字符串形式的设计稿宽度和百分比单位', () => {
    assert.equal(
        convert('.box{width:683px}', { divisor: '1366', replace: '%' }),
        '.box{width:50.0000%}'
    )
    assert.equal(convert('.box{height:90px}', { divisor: 900, replace: 'vh' }), '.box{height:10.0000vh}')
})

test('拒绝非正数和非有限的设计稿宽度', () => {
    for (const divisor of [0, '0', -1, Infinity, NaN, 'bad', null, true]) {
        assert.throws(() => convert('.box{width:192px}', { divisor }), /divisor/)
    }
})

test('拒绝错误单位和超出数值范围的结果', () => {
    for (const replace of ['px', 'vww', '', null]) {
        assert.throws(() => convert('.a{width:2px}', { replace }), /replace/)
    }
    assert.throws(() => convert('.a{width:2px}', { divisor: Number.MIN_VALUE }), RangeError)
})

test('vw 和 % 按宽度换算，vh 按高度换算，默认高度为 1080', () => {
    const css = '.box{margin:108px}'
    assert.equal(convert(css, { unit: 'vh' }), '.box{margin:10.0000vh}')
    const size = { width: 1200, height: 600, precision: 2 }
    for (const [unit, expected] of [['vw', '9.00vw'], ['%', '9.00%'], ['vh', '18.00vh'], ['dvh', '18.00dvh']]) {
        assert.equal(convert(css, { ...size, unit }), `.box{margin:${expected}}`)
    }
})

test('横竖屏互换时，vmin 始终取短边，vmax 始终取长边', () => {
    for (const [width, height] of [[400, 800], [800, 400]]) {
        const css = '.box{width:40px}'
        assert.equal(convert(css, { width, height, unit: 'vmin' }), '.box{width:10.0000vmin}')
        assert.equal(convert(css, { width, height, unit: 'vmax' }), '.box{width:5.0000vmax}')
    }
})

test('rem 直接除以基准字号，精度可取 0 到 10 位', () => {
    const css = '.box{margin:26px -2.5px 1px}'
    assert.equal(convert(css, { unit: 'rem' }), '.box{margin:1.6250rem -0.1563rem 1px}')
    assert.equal(convert('.a{width:26px}', { unit: 'rem', precision: 0 }), '.a{width:2rem}')
    assert.equal(
        convert(css, { unit: 'rem', base: 20, precision: 10 }),
        '.box{margin:1.3000000000rem -0.1250000000rem 1px}'
    )
})

test('拒绝无效的目标单位、尺寸、字号和精度', () => {
    const invalid = [
        { unit: 'em' }, { unit: 'vw;' }, { width: 0 }, { unit: 'vh', height: -1 },
        { unit: 'rem', base: 0 }, { unit: 'rem', base: Infinity },
        { precision: -1 }, { precision: 11 }, { precision: 1.5 }, { precision: NaN }, { onWarning: false }
    ]
    for (const options of invalid) {
        assert.throws(() => convert('.a{width:32px}', options), JSON.stringify(options))
    }
})

test('百分比保护线宽、阴影、字体和未知上下文，只统计真正改写的尺寸', () => {
    const unchanged = 'border:2px solid; outline-width:3px; box-shadow:4px 5px; font-size:16px; line-height:20px; --gap:10px;'
    const css = '.card{' + unchanged + ' WIDTH:75px; border-radius:15px; padding-inline-start:30px}'
    const warnings = []
    const result = convertWithStats(css, {
        unit: '%', width: 375, precision: 1, onWarning: warning => warnings.push(warning)
    })
    assert.deepEqual(result, {
        css: '.card{' + unchanged + ' WIDTH:20.0%; border-radius:4.0%; padding-inline-start:8.0%}',
        count: 3
    })
    assert.deepEqual(warnings.map(w => w.value), ['2px', '3px', '4px', '5px', '16px', '20px', '10px'])
    assert.ok(warnings.every(w => w.code === 'UNSUPPORTED_PERCENTAGE' && w.unit === '%'))
    assert.equal(convert('.a{border:2px solid}', { unit: 'rem' }), '.a{border:0.1250rem solid}')
})

test('百分比嵌套函数按上下文保留尺寸，退出函数后恢复外层规则', () => {
    const css = 'a{margin:custom(calc(8px + 4px)) 10px; width:clamp(12px,calc(100% - (var(--w, 8px))),20px);' +
        'transform:translateX(calc(10px + 5px)) translateZ(8px);grid-template-columns:repeat(2,minmax(12px,1fr))}'
    const expected = 'a{margin:custom(calc(8px + 4px)) 10%; width:clamp(12%,calc(100% - (var(--w, 8%))),20%);' +
        'transform:translateX(calc(10% + 5%)) translateZ(8px);grid-template-columns:repeat(2,minmax(12%,1fr))}'
    assert.equal(convert(css, { replace: '%', divisor: 100, precision: 0 }), expected)
})

test('仅修剪小数末尾多余的零，保留整数末位、显式符号、指数和舍入保护', () => {
    const options = { unit: 'rem', trimZeros: true, base: 16, keepSmall: false }
    const css = 'a{margin:1600px -24px +16px 0.25px;padding:16.128px 1.6e31px}'
    assert.equal(convert(css, options), 'a{margin:100rem -1.5rem +1rem 0.0156rem;padding:1.008rem 1e+30rem}')
    assert.equal(convert('width:160px', { ...options, precision: 0 }), 'width:10rem')
    assert.equal(convert('width:16px', { unit: 'rem' }), 'width:1.0000rem')
    assert.equal(convert('width:0.001px', { ...options, precision: 2 }), 'width:0.001px')
})

test('绝对值范围包含边界，细线和零值保护仍生效，主动排除的尺寸无警告', () => {
    const options = { minPx: '4', maxPx: '8', unit: 'rem', trimZeros: true }
    assert.equal(convert('margin:2px -4px 8px -9px', options), 'margin:2px -0.25rem 0.5rem -9px')
    assert.equal(convert('margin:1px 0px', { ...options, minPx: 0 }), 'margin:1px 0px')
    assert.equal(convert('margin:1px 0px', { ...options, minPx: 0, keepSmall: false }), 'margin:0.0625rem 0px')
    const warnings = []
    convert('border:2px solid;outline:8px solid', { ...options, unit: '%', onWarning: w => warnings.push(w) })
    assert.deepEqual(warnings.map(w => w.value), ['8px'])
})

test('严格百分比仅处理水平书写下常见的参考宽度属性，不能被嵌套函数绕过', () => {
    const options = { unit: '%', width: 375, percentBase: '300', strictPercent: true, trimZeros: true }
    const warnings = []
    const allowed = 'WIDTH:75px;min-width:75px;max-width:75px;left:-75px;right:75px;' +
        'padding-top:75px;margin:75px; width:calc(100% - var(--gap, 75px));'
    const blocked = 'height:75px;top:75px;gap:75px;border-radius:75px;transform:translateX(calc(75px + 1px));' +
        'background-size:75px;grid-template-columns:repeat(2,minmax(75px,1fr));width:custom(75px);'
    const result = convertWithStats('a{' + allowed + blocked + '}', { ...options, onWarning: w => warnings.push(w) })
    assert.equal(result.css, 'a{' + allowed.replaceAll('75px', '25%') + blocked + '}')
    assert.equal(result.count, 8)
    assert.equal(warnings.length, 8)
    assert.ok(warnings.every(w => w.code === 'UNSUPPORTED_PERCENTAGE' && /300px.*严格/.test(w.message)))
    assert.equal(convert('height:75px', { ...options, strictPercent: false }), 'height:25%')
    assert.equal(convert('height:75px', { ...options, unit: 'vw' }), 'height:20vw')
    assert.equal(convert('height:75px', { unit: '%', width: 375 }), 'height:20.0000%')
})

test('无效的精度开关、百分比和像素上下限会在处理前被拒绝', () => {
    for (const options of [
        { strictPercent: 'true' }, { trimZeros: 1 }, { percentBase: '0' }, { percentBase: Infinity },
        { minPx: '' }, { minPx: -1 }, { minPx: Infinity }, { minPx: 32, maxPx: 16 },
        { maxPx: 0 }, { maxPx: Infinity }, { maxPx: '32px' }
    ]) assert.throws(() => convert('', options), /trimZeros|strictPercent|percentBase|minPx|maxPx/)
})

test('低精度保留正负非零尺寸，零值和细线不触发警告', () => {
    const warnings = []
    const css = 'a{margin:8px -4PX +2px 96px;padding:0px -.5px 1px}'
    const result = convertWithStats(css, { precision: 0, onWarning: w => warnings.push(w) })
    assert.deepEqual(result, { css: css.replace('96px', '5vw'), count: 1 })
    assert.deepEqual(warnings.map(w => w.value), ['8px', '-4PX', '+2px'])
    assert.ok(warnings.every(w => w.code === 'ROUNDED_TO_ZERO' && w.unit === 'vw'))
    assert.equal(convert('margin:8px -4PX', { precision: 2 }), 'margin:0.42vw -0.21vw')
    assert.equal(convert('margin:1px -.5px 0px', { keepSmall: false, unit: 'rem', precision: 0 }), 'margin:1px -.5px 0px')
})

test('警告指向原文中的尺寸，保留换行、注释、前缀和原有格式', () => {
    const css = '.a {\r\n  *border: /* 📐 */ 2px solid;\r\n  margin: 192px /* x */\r\n    -2px;\r\n}'
    const warnings = []
    const result = convert(css, { unit: '%', precision: 0, onWarning: w => warnings.push(w) })
    assert.equal(result, css.replace('192px', '10%'))
    assert.deepEqual(warnings.map(({ code, property, value, file, line, column }) =>
        [code, property, value, file, line, column]), [
        ['UNSUPPORTED_PERCENTAGE', 'border', '2px', undefined, 2, css.split('\n')[1].indexOf('2px') + 1],
        ['ROUNDED_TO_ZERO', 'margin', '-2px', undefined, 4, 5]
    ])
})
