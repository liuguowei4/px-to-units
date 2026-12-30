const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const postcss = require('postcss')
const pxToUnits = require('px-to-units/postcss')
const { convert } = require('px-to-units')

async function project(t) {
    const root = await fs.mkdtemp(path.join(__dirname, '.px-postcss-'))
    t.after(async () => {
        assert.equal(path.dirname(root), __dirname)
        assert.ok(path.basename(root).startsWith('.px-postcss-'))
        await fs.rm(root, { recursive: true, force: true, maxRetries: 3 })
    })
    return root
}

test('PostCSS 入口支持 CommonJS、ESM 和直接使用插件工厂', async () => {
    const { default: plugin } = await import('px-to-units/postcss')
    assert.equal(plugin, pxToUnits)
    assert.equal(plugin.postcss, true)
    assert.equal(plugin().postcssPlugin, 'px-to-units')
    const result = postcss([plugin]).process('a{width:192px}', { from: undefined })
    assert.equal(result.css, 'a{width:10.0000vw}')
    assert.throws(() => plugin({ width: 0 }), /width/)
    assert.throws(() => plugin({ unit: 'px' }), /unit/)
})

test('标准 postcss.config.cjs 可以用包子路径加载插件和传入选项', async t => {
    const { createServer } = await import('vite')
    const root = await project(t)
    await fs.writeFile(path.join(root, 'postcss.config.cjs'),
        "module.exports = { plugins: { 'px-to-units/postcss': { unit: 'rem', base: 20, precision: 2 } } }")
    await fs.writeFile(path.join(root, 'style.css'), 'a{margin:30px 1px}')
    const server = await createServer({
        root, configFile: false, logLevel: 'silent',
        server: { middlewareMode: true, watch: null, hmr: false },
        optimizeDeps: { noDiscovery: true }
    })
    try {
        const result = await server.transformRequest('/style.css?direct')
        assert.match(result.code, /margin:\s*1\.50rem 1px/)
    } finally {
        await server.close()
    }
})

test('PostCSS 根据 from 就近读取配置，同一实例隔离不同目录并声明配置依赖', async t => {
    const root = await project(t)
    const nested = path.join(root, 'nested')
    const config = path.join(root, 'px-to-units.config.json')
    await fs.mkdir(nested)
    await fs.writeFile(config, JSON.stringify({
        width: 320, height: 600, trimZeros: true, exclude: ['vendor'],
        rules: { width: 'vw', height: 'vh', 'font-size': 'rem', 'border*': false }
    }))
    const other = path.join(nested, 'px-to-units.config.json')
    await fs.writeFile(other, JSON.stringify({ unit: 'rem', precision: 1 }))
    const processor = postcss([pxToUnits({ width: 375 })])
    const css = '.a{width:75px;height:60px;font-size:24px;border:2px solid}'
    const run = file => processor.process(css, { from: path.join(root, file) })
    const [first, second, excluded] = await Promise.all([run('src/a.css'), run('nested/b.css'), run('vendor/c.css')])
    assert.equal(first.css, '.a{width:20vw;height:10vh;font-size:1.5rem;border:2px solid}')
    assert.equal(second.css, '.a{width:4.7rem;height:3.8rem;font-size:1.5rem;border:0.1rem solid}')
    assert.equal(excluded.css, css)
    assert.deepEqual([first, second, excluded].map(result => result.messages.map(m => [m.type, m.plugin, m.file])), [
        [['dependency', 'px-to-units', config]], [['dependency', 'px-to-units', other]], [['dependency', 'px-to-units', config]]
    ])
    await fs.writeFile(other, JSON.stringify({ rules: [{ property: 'font-size', selector: '.a', unit: 'rem' }] }))
    assert.match((await run('nested/b.css')).css, /font-size:1\.5000rem/)
})

test('PostCSS 支持 cwd 相对配置路径、禁用配置和规则级百分比保护', async t => {
    const root = await project(t)
    const file = path.join(root, 'custom.json')
    const from = path.join(root, 'src', 'test.css')
    await fs.writeFile(file, JSON.stringify({ rules: { height: { unit: '%', strictPercent: true } } }))
    await fs.writeFile(path.join(root, 'px-to-units.config.json'), '{')
    const css = 'a{height:48px}'
    const custom = pxToUnits({ config: path.relative(process.cwd(), file) })
    const result = await postcss([custom]).process(css, { from })
    assert.equal(result.css, css)
    assert.equal(result.warnings().length, 1)
    assert.match(result.warnings()[0].text, /百分比/)
    const disabled = await postcss([pxToUnits({ config: false })]).process(css, { from })
    assert.equal(disabled.css, 'a{height:2.5000vw}')
    assert.deepEqual(disabled.messages, [])
    assert.throws(() => postcss([pxToUnits()]).process(css, { from }).css, /px-to-units\.config\.json/)
})

test('PostCSS 与转换核心生成一致的 CSS，保留源映射、注释和转义尺寸', async () => {
    const source = '@media (min-width:400px){.a{margin:-15px /* 3px */ 1px;content:"8px";width:calc(100% - 30p\\78)}}'
    for (const unit of ['vw', 'dvh', 'rem', '%']) {
        const options = { unit, width: 375, height: 800, precision: 3, keepSmall: false }
        const result = await postcss([pxToUnits(options)]).process(source, {
            from: 'input.css', to: 'output.css', map: { inline: false, annotation: false }
        })
        assert.equal(result.css, convert(source, options))
        assert.match(result.css, /\/\* 3px \*\//)
        assert.doesNotMatch(result.css, /30p/)
        const map = result.map.toJSON()
        assert.ok(map.mappings)
        assert.deepEqual(map.sourcesContent, [source])
    }
})

test('默认 PostCSS 警告关联具体声明和原始位置，相同的值也能分别定位', () => {
    const source = '.card{\r\n  border:2px solid;\r\n  margin:192px /* 2px */ 2px 2px;\r\n}'
    const result = postcss([pxToUnits({ unit: '%', precision: 0 })]).process(source, { from: 'card.css' })
    assert.equal(result.css, source.replace('192px', '10%'))
    const warnings = result.warnings()
    assert.deepEqual(warnings.map(w => w.node.prop), ['border', 'margin', 'margin'])
    assert.match(warnings[0].text, /百分比/)
    assert.match(warnings[1].text, /舍入为零/)
    const lines = source.split('\r\n')
    assert.deepEqual(warnings.map(w => [w.line, w.column]), [
        [2, lines[1].indexOf('2px') + 1],
        [3, lines[2].indexOf('2px 2px') + 1],
        [3, lines[2].lastIndexOf('2px') + 1]
    ])
    for (const warning of warnings) {
        assert.equal(warning.plugin, 'px-to-units')
        assert.equal(warning.endColumn, warning.column + 3)
        assert.equal(warning.node.source.input.file, path.resolve('card.css'))
    }
})

test('自定义回调取代默认警告，同一插件实例可用于多份样式', async () => {
    const warnings = []
    const processor = postcss([pxToUnits({ unit: '%', onWarning: warning => warnings.push(warning) })])
    for (const from of ['a.css', 'b.css']) {
        const result = await processor.process('a{border:4px solid}', { from })
        assert.equal(result.warnings().length, 0)
    }
    assert.deepEqual(warnings.map(w => [w.file, w.code, w.line, w.column]), [
        [path.resolve('a.css'), 'UNSUPPORTED_PERCENTAGE', 1, 10],
        [path.resolve('b.css'), 'UNSUPPORTED_PERCENTAGE', 1, 10]
    ])
})

test('严格百分比下插件保留警告的原始位置，去尾零不改变后续定位', () => {
    const css = '.a{width:120px;height:60px;transform:translateX(24px);border:4px solid}'
    const options = { unit: '%', percentBase: 480, strictPercent: true, trimZeros: true, ignoreProperties: 'border*' }
    const result = postcss([pxToUnits(options)]).process(css, { from: 'card.css' })
    assert.equal(result.css, css.replace('120px', '25%'))
    assert.deepEqual(result.warnings().map(w => w.column), [css.indexOf('60px') + 1, css.indexOf('24px') + 1])
    assert.ok(result.warnings().every(w => /480px.*严格/.test(w.text)))
})

test('尊重上游插件改写的值和无来源的新节点，后续 OnceExit 直接看到结果', () => {
    const source = 'a{margin:10px /* old */ 20px}'
    const upstream = {
        postcssPlugin: 'prepare-styles',
        Once(root) {
            root.first.append({ prop: 'width', value: '75px' }, { prop: 'border', value: '2px solid' })
        },
        Declaration: {
            margin(decl) { decl.value = '15px' }
        }
    }
    const downstream = {
        postcssPlugin: 'inspect-styles',
        OnceExit(root) {
            assert.deepEqual(root.first.nodes.map(d => d.value), ['4.0000%', '20.0000%', '2px solid'])
        }
    }
    const result = postcss([upstream, pxToUnits({ width: 375, unit: '%' }), downstream])
        .process(source, { from: undefined })
    assert.doesNotMatch(result.css, /old/)
    const warnings = result.warnings()
    assert.equal(warnings.length, 1)
    assert.equal(warnings[0].node.source, undefined)
    assert.match(warnings[0].toString(), /百分比/)

    const custom = []
    const plugin = pxToUnits({ unit: '%', onWarning: warning => custom.push(warning) })
    const second = postcss([upstream, plugin]).process(source, { from: undefined })
    assert.equal(second.warnings().length, 0)
    assert.deepEqual(custom.map(w => [w.property, w.file, w.line, w.column]), [['border', undefined, 1, 1]])
})
