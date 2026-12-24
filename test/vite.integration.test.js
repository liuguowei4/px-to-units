const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const pxToUnits = require('px-to-units/vite')

async function project(t, files) {
    // Windows 沙箱的临时目录可能带有 #，Vite 会把后半段当作 URL 片段。
    const root = await fs.mkdtemp(path.join(__dirname, '.px-vite-'))
    t.after(() => fs.rm(root, { recursive: true, force: true }))
    for (const [name, contents] of Object.entries(files)) {
        const file = path.join(root, name)
        await fs.mkdir(path.dirname(file), { recursive: true })
        await fs.writeFile(file, contents)
    }
    return { root, configFile: false, logLevel: 'silent' }
}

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
