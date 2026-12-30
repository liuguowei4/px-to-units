const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const pxToUnits = require('px-to-units/vite')

async function project(t, files) {
    // Windows 沙箱的临时目录可能带有 #，Vite 会把后半段当作 URL 片段。
    const root = await fs.mkdtemp(path.join(__dirname, '.px-vite-'))
    t.after(async () => {
        assert.equal(path.dirname(root), __dirname)
        assert.ok(path.basename(root).startsWith('.px-vite-'))
        await fs.rm(root, { recursive: true, force: true, maxRetries: 3 })
    })
    for (const [name, contents] of Object.entries(files)) {
        const file = path.join(root, name)
        await fs.mkdir(path.dirname(file), { recursive: true })
        await fs.writeFile(file, contents)
    }
    return { root, configFile: false, logLevel: 'silent' }
}

test('Vite 在 root 查找项目配置，合并显式选项并按配置目录排除样式', async t => {
    const { createServer } = await import('vite')
    const source = '.card{width:75px;height:60px;font-size:24px;padding:12px;border:2px solid}'
    const config = await project(t, {
        'px-to-units.config.json': JSON.stringify({
            mixed: true, width: 300, height: 600, trimZeros: true,
            rules: { padding: false }, exclude: ['app/vendor/**']
        }),
        'app/src/card.css': source,
        'app/vendor/card.css': source
    })
    const server = await createServer({
        ...config, root: path.join(config.root, 'app'), plugins: [pxToUnits({ width: 375 })],
        server: { middlewareMode: true, watch: null, hmr: false },
        optimizeDeps: { noDiscovery: true }
    })
    try {
        const css = await server.transformRequest('/src/card.css?direct')
        assert.match(css.code, /width:\s*20vw/)
        assert.match(css.code, /height:\s*10vh/)
        assert.match(css.code, /font-size:\s*1\.5rem/)
        assert.match(css.code, /padding:\s*12px/)
        assert.match(css.code, /border:\s*2px solid/)
        const vendor = await server.transformRequest('/vendor/card.css?direct')
        assert.match(vendor.code, /width:\s*75px/)
    } finally {
        await server.close()
    }
})

test('Vite 跟踪项目配置的创建、修改和删除，更新后重新判断排除规则', async t => {
    const { root } = await project(t, {})
    const filename = path.join(root, 'px-to-units.config.json')
    const file = path.join(root, 'card.css')
    const plugin = pxToUnits()
    const watch = new Set()
    const transform = () => plugin.transform.call({
        addWatchFile: id => watch.add(path.resolve(id))
    }, '.card{width:75px}', file + '?direct')
    plugin.configResolved({ root, command: 'serve' })
    assert.equal(transform().code, '.card{width:3.9063vw}')
    assert.ok(watch.has(filename))
    await fs.writeFile(filename, JSON.stringify({ exclude: ['card.css'] }))
    plugin.watchChange(filename)
    watch.clear()
    assert.equal(transform(), null)
    assert.ok(watch.has(filename))
    await fs.writeFile(filename, JSON.stringify({ width: 375, trimZeros: true }))
    plugin.watchChange(filename.replaceAll('\\', '/'))
    assert.equal(transform().code, '.card{width:20vw}')
    await fs.unlink(filename)
    plugin.watchChange(filename)
    assert.equal(transform().code, '.card{width:3.9063vw}')
})

test('Vite 的 config 相对 root 解析，显式排除覆盖项目排除，关闭配置可绕过无效文件', async t => {
    const { root } = await project(t, {
        'px-to-units.config.json': '{',
        'custom.json': JSON.stringify({ width: 375, trimZeros: true, exclude: ['**/*.css'] })
    })
    const css = 'a{width:75px}'
    const file = path.join(root, 'a.css')
    const custom = pxToUnits({ config: 'custom.json', exclude: /old\.css$/ })
    custom.configResolved({ root })
    assert.equal(custom.transform(css, file).code, 'a{width:20vw}')
    assert.equal(custom.transform(css, path.join(root, 'old.css')), null)
    const disabled = pxToUnits({ config: false, unit: 'rem', precision: 1 })
    disabled.configResolved({ root })
    assert.equal(disabled.transform(css, file).code, 'a{width:4.7rem}')
    assert.throws(() => pxToUnits().configResolved({ root }), /px-to-units\.config\.json/)
})

test('Vite 开发模式保留 PostCSS 配置，转换 @import 和 ?inline，跳过 ?raw', async t => {
    const { createServer } = await import('vite')
    const source = '@import "./gap.css"; .card { width: 24px; border: 1px solid red }'
    const config = await project(t, {
        'style.css': source,
        'gap.css': '.grid { gap: 8px }',
        'postcss.config.cjs': `module.exports = { plugins: [{
            postcssPlugin: 'change-color',
            Declaration(decl) { decl.value = decl.value.replace('red', 'blue') }
        }] }`
    })
    const server = await createServer({
        ...config,
        plugins: [pxToUnits({ unit: 'rem', base: 16, precision: 2 })],
        server: { middlewareMode: true, watch: null, hmr: false },
        optimizeDeps: { noDiscovery: true }
    })
    try {
        const injected = await server.transformRequest('/style.css')
        assert.match(injected.code, /1\.50rem/)
        const direct = await server.transformRequest('/style.css?direct')
        assert.match(direct.code, /gap:\s*0\.50rem/)
        assert.match(direct.code, /width:\s*1\.50rem/)
        assert.match(direct.code, /1px solid blue/)
        const inline = await server.transformRequest('/style.css?inline')
        assert.match(inline.code, /export default/)
        assert.match(inline.code, /1\.50rem/)
        const raw = await server.transformRequest('/style.css?raw')
        assert.match(raw.code, /24px/)
        assert.doesNotMatch(raw.code, /rem\b/)
    } finally {
        await server.close()
    }
    assert.equal(await fs.readFile(path.join(config.root, 'style.css'), 'utf8'), source)
})

test('Vite 处理百分比样式时保留边框和会舍入为零的尺寸', async t => {
    const { createServer } = await import('vite')
    const config = await project(t, {
        'card.css': '.card { width: 192px; border: 2px solid; margin: -4px; }'
    })
    const server = await createServer({
        ...config,
        plugins: [pxToUnits({ unit: '%', precision: 0 })],
        server: { middlewareMode: true, watch: null, hmr: false },
        optimizeDeps: { noDiscovery: true }
    })
    try {
        const direct = await server.transformRequest('/card.css?direct')
        assert.match(direct.code, /width:\s*10%/)
        assert.match(direct.code, /border:\s*2px solid/)
        assert.match(direct.code, /margin:\s*-4px/)
    } finally {
        await server.close()
    }
})

test('Vite 生产构建转换 CSS Modules，保留被排除的样式和依赖', async t => {
    const { build } = await import('vite')
    const config = await project(t, {
        'index.html': '<script type="module" src="./main.js"></script>',
        'main.js': `import styles from './app.module.css'
            import './skip.css'
            import './node_modules/vendor/theme.css'
            document.body.className = styles.card`,
        'app.module.css': '.card { width: 75px; padding: 1px }',
        'skip.css': '.skip { margin: 12px }',
        'node_modules/vendor/theme.css': '.vendor { height: 30px }'
    })
    const { output } = await build({
        ...config,
        plugins: [pxToUnits({ width: 375, keepSmall: false, precision: 2, exclude: /skip\.css$/ })],
        css: { modules: { generateScopedName: 'scoped_[local]' } },
        build: { write: false, cssMinify: false }
    })
    const css = output.filter(item => item.type === 'asset' && item.fileName.endsWith('.css'))
        .map(item => Buffer.from(item.source).toString()).join('\n')
    assert.match(css, /\.scoped_card\b/)
    assert.match(css, /width:\s*20\.00vw/)
    assert.match(css, /padding:\s*0\.27vw/)
    assert.match(css, /margin:\s*12px/)
    assert.match(css, /height:\s*30px/)
})
