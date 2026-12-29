const test = require('node:test')
const assert = require('node:assert/strict')
const postcss = require('postcss')
const { convert, preview } = require('px-to-units')
const postcssPlugin = require('px-to-units/postcss')
const vitePlugin = require('px-to-units/vite')

const options = { unit: 'rem', precision: 0 }

test('ignore-next 跳过同层的下一项，保留普通注释、规则和 at-rule 的完整内容', () => {
    const css = [
        '/* px-to-units-ignore-next */ /* note */ .a { width: 16px }',
        '/*px-to-units-ignore-next*/ @media (min-width: 16px) { .b { padding: 16px } }',
        '.c { /* px-to-units-ignore-next */ /* note */ border: 16px solid; height: 32px }',
        '.d { /* px-to-units-ignore-next */ }',
        '.e { width: 48px }'
    ].join('\r\n')
    const result = preview(css, options)
    assert.equal(result.css, css.replace('32px', '2rem').replace('48px', '3rem'))
    assert.equal(result.count, 2)
    assert.deepEqual(result.changes.map(c => [c.property, c.line]), [['height', 3], ['width', 5]])
})

test('disable 与 enable 成对嵌套，缺失或多余的结束指令不影响外层', () => {
    const css = [
        '/* px-to-units-enable */ /* px-to-units-disable */',
        '.a { /* px-to-units-enable */ margin: 16px }',
        '/* px-to-units-disable */ .b { width: 16px } /* px-to-units-enable */',
        '.c { left: 16px } /* px-to-units-enable */',
        '@media screen { .d { top: 32px; /* px-to-units-disable */ left: 16px } .e { width: 48px } }',
        '/* px-to-units-disable */ .f { height: 16px }'
    ].join('\n')
    assert.equal(convert(css, options), css.replace('32px', '2rem').replace('48px', '3rem'))
})

test('只识别独立指令，不匹配字符串、值内注释或描述文字', () => {
    const css = 'a{content:"/* px-to-units-disable */"; margin:16px /* px-to-units-disable */ 32px; /* px-to-units-disable? */ top:48px}'
    assert.equal(convert(css, options), css.replace('16px', '1rem').replace('32px', '2rem').replace('48px', '3rem'))
})

test('属性支持不区分大小写的通配筛选，忽略优先，空白名单保持原文', () => {
    const css = 'a{margin:16px;MARGIN-LEFT:32px;margin-top:48px; padding:64px; top:80px}'
    const settings = { ...options, includeProperties: [' margin* ', 'p*dd*ng'], ignoreProperties: 'MARGIN-TOP' }
    assert.equal(convert(css, settings), css.replace('16px', '1rem').replace('32px', '2rem').replace('64px', '4rem'))
    assert.equal(convert(css, { ...options, includeProperties: [] }), css)
    assert.equal(convert(css, { ...options, ignoreProperties: '*' }), css)
})

test('自定义属性名称区分大小写，跳过定义不妨碍其他声明中的 var 回退值', () => {
    const css = ':root{--Gap:16px;--gap:32px} a{margin:var(--Gap,48px)}'
    const fallback = css.replace('48px', '3rem')
    assert.equal(convert(css, { ...options, ignoreProperties: '--Gap' }), fallback.replace('32px', '2rem'))
    assert.equal(convert(css, { ...options, ignoreProperties: '*Gap' }), fallback.replace('32px', '2rem'))
    assert.equal(convert(css, { ...options, convertCustomProperties: false }), fallback)
})

test('命中分组选择器中的任一项就跳过子树，逗号和正则特殊字符按字面处理', () => {
    const css = [
        '.card,:is(.a, .b){width:16px; @media screen { & > .icon {height:16px} }}',
        '[data-id="a,b"]{left:16px} .vendor-btn:hover{top:16px}',
        '.Vendor-btn:hover{top:32px} .card{margin:48px}'
    ].join('\n')
    const ignoreSelectors = [':is(.a, .b)', '[data-id="a,b"]', '.vendor-*:hover']
    assert.equal(convert(css, { ...options, ignoreSelectors }), css.replace('32px', '2rem').replace('48px', '3rem'))
})

test('预览、PostCSS 和 Vite 使用相同的忽略规则，忽略项不计数或触发警告', () => {
    const css = '.skip{border:4px solid} .a{/* px-to-units-ignore-next */outline:8px solid;box-shadow:2px 2px;width:192px}'
    const settings = { unit: '%', precision: 0, ignoreSelectors: '.skip', ignoreProperties: 'box-*' }
    const expected = css.replace('192px', '10%')
    const result = preview(css, settings)
    assert.equal(result.count, 1)
    assert.equal(result.css, expected)
    assert.deepEqual(result.warnings, [])
    const processed = postcss([postcssPlugin(settings)]).process(css, { from: 'a.css' })
    assert.equal(processed.css, expected)
    assert.deepEqual(processed.warnings(), [])
    const plugin = vitePlugin({ ...settings, onWarning: assert.fail })
    assert.equal(plugin.transform(css, '/src/a.css').code, expected)
    assert.equal(plugin.transform('.skip{width:16px}', '/src/b.css'), null)
})

test('读取上游 PostCSS 插件插入的指令，重复使用处理器不会串联状态', () => {
    const upstream = {
        postcssPlugin: 'add-directive',
        Once(root) {
            if (root.first.selector === 'a') root.prepend(postcss.comment({ text: 'px-to-units-disable' }))
        }
    }
    const processor = postcss([upstream, postcssPlugin(options)])
    const render = source => processor.process(source, { from: undefined }).css
    assert.match(render('a{width:16px}'), /a\{width:16px\}$/)
    assert.equal(render('b{width:16px}'), 'b{width:1rem}')
})

test('拒绝配置类型错误和空模式', () => {
    for (const key of ['includeProperties', 'ignoreProperties', 'ignoreSelectors']) {
        for (const value of [null, true, '  ', ['width', 3], ['']]) {
            assert.throws(() => convert('', { [key]: value }), new RegExp(key))
        }
    }
    assert.throws(() => convert('', { convertCustomProperties: 'false' }), /convertCustomProperties/)
})
