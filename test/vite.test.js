const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const pxToUnits = require('px-to-units/vite')
const { convert } = require('px-to-units')

test('Vite 插件可从独立入口以 ESM 和 CommonJS 加载', async () => {
    const { default: plugin } = await import('px-to-units/vite')
    assert.equal(plugin, pxToUnits)
    assert.equal(plugin().name, 'px-to-units')
})

test('插件复用转换规则，向 Vite 返回源映射，不插入映射注释', () => {
    const source = '@media (min-width: 960px) {\n  .icon-24px { margin: -54px 1px; content: "48px"; width: calc(100% - 24PX) }\n}'
    for (const unit of ['vw', 'dvh', 'rem', 'vmin', 'vmax', '%']) {
        const options = { unit, width: 375, height: 800, base: 20, precision: 3 }
        const { code, map } = pxToUnits(options).transform(source, '/src/style.css?direct')
        assert.equal(code, convert(source, options))
        assert.equal(map.version, 3)
        assert.ok(map.mappings)
        assert.deepEqual(map.sourcesContent, [source])
    }
})

test('不处理非样式模块、资源代理、虚拟模块、第三方依赖和无变化的 CSS', () => {
    const plugin = pxToUnits()
    for (const id of [
        '/src/main.js', '/src/Card.vue', '/src/Card.vue?vue&type=script&lang.ts',
        '/src/a.css?raw', '/src/a.css?import&url', '/src/a.css?worker',
        '/src/a.css?sharedworker', '/src/a.css?commonjs-proxy', '\0virtual.css',
        '/project/node_modules/lib/index.css', 'D:\\project\\node_modules\\lib\\index.css'
    ]) {
        assert.equal(plugin.transform('invalid { width: 12px', id), null, id)
    }
    assert.equal(plugin.transform('.card{width:10vw}', '/src/a.css'), null)
    assert.equal(plugin.transform('.icon-24px {border:1px solid; content:"32px"}', '/src/a.css'), null)
    assert.equal(plugin.transform('.a{width:192p\\78}', '/src/a.css').code, '.a{width:10.0000vw}')
})

test('按 Vite root 匹配入口，排除优先，组件样式按组件路径匹配', () => {
    const plugin = pxToUnits({ include: ['src/**', /\/shared\/theme\.css$/], exclude: ['**/ignore/**', /old\.css$/] })
    const root = path.resolve('example-project')
    plugin.configResolved({ root })
    const transform = id => plugin.transform('.a{width:192px}', path.join(root, id))
    for (const id of ['src/a.css?inline', 'src/card.module.scss', 'src/Card.vue?vue&type=style&index=0&lang.css', 'shared/theme.css']) {
        assert.equal(transform(id).code, '.a{width:10.0000vw}', id)
    }
    for (const id of ['src/ignore/card.css', 'src/old.css?direct', 'other/a.css', 'src/node_modules/lib.css']) {
        assert.equal(transform(id), null, id)
    }
})

test('在初始化时校验转换选项，解析错误包含样式路径和位置', () => {
    assert.throws(() => pxToUnits({ unit: 'px' }), /unit/)
    assert.throws(() => pxToUnits({ width: 0 }), /width/)
    assert.throws(() => pxToUnits({ keepSmall: 1 }), /keepSmall/)
    assert.throws(() => pxToUnits().transform('\n.card { width: 12px', '/src/bad.css?direct'), {
        name: 'CssSyntaxError', file: /bad\.css$/, line: 2, column: 1
    })
})
