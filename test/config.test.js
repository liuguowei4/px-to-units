const test = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { loadConfig, convert, preview, convertFile, convertDirectory, previewFiles } = require('px-to-units')
const { CONFIG_NAME, resolveProject } = require('../src/config')

async function workspace(t) {
    const parent = path.resolve(os.tmpdir())
    const root = await fs.mkdtemp(path.join(parent, 'px-project-'))
    t.after(async () => {
        assert.equal(path.dirname(root), parent)
        assert.ok(path.basename(root).startsWith('px-project-'))
        await fs.rm(root, { recursive: true, force: true, maxRetries: 3 })
    })
    const dir = await fs.realpath(root)
    const file = (...parts) => path.join(dir, ...parts)
    await fs.mkdir(file('src', 'ui'), { recursive: true })
    return { file, dir }
}

test('查找最近的配置，不跨工作区边界，也不会将父项目和子项目混合', async t => {
    const { dir, file } = await workspace(t)
    const cwd = file('src', 'ui')
    assert.equal(loadConfig({ cwd }), undefined)
    await fs.writeFile(file(CONFIG_NAME), '\uFEFF{"$schema":"./schema.json","base":24,"mixed":true}')
    assert.deepEqual(loadConfig({ cwd }), { filename: file(CONFIG_NAME), options: { base: 24, mixed: true } })
    assert.equal(resolveProject({}, cwd, file('src')).filename, undefined)
    assert.equal(resolveProject({}, dir, file('src')).filename, undefined)
    assert.equal(resolveProject({}, cwd, dir).filename, file(CONFIG_NAME))
    await fs.writeFile(file('src', CONFIG_NAME), '{"unit":"rem"}')
    assert.deepEqual(loadConfig({ cwd }).options, { unit: 'rem' })
    assert.equal(loadConfig({ config: false, cwd }), undefined)
    assert.equal(loadConfig({ config: '../../' + CONFIG_NAME, cwd }).options.base, 24)
    assert.equal(convert('a{width:24px}', { config: file('src', CONFIG_NAME) }), 'a{width:1.5000rem}')
})

test('字符串 API 按工作目录自动查找，行内显式选项替换同名项，未提供的布尔值继承项目配置', async t => {
    const { file } = await workspace(t)
    await fs.writeFile(file(CONFIG_NAME), JSON.stringify({
        width: 375, height: 812, mixed: true, keepSmall: false, trimZeros: true,
        rules: { 'font-size': 'vh', width: false }
    }))
    const code = [
        'const {convert, preview} = require(process.argv[1])',
        'const css = "a{width:75px;font-size:16px;left:1px}"',
        'console.log(JSON.stringify([',
        '  convert(css),',
        '  preview(css, {width:100, keepSmall:undefined, rules:{"font-size":"rem"}}).css,',
        '  convert(css, {config:false, unit:"rem", precision:1})',
        ']))'
    ].join('\n')
    const output = execFileSync(process.execPath, ['-e', code, require.resolve('px-to-units')], {
        cwd: file('src', 'ui'), encoding: 'utf8', windowsHide: true
    })
    assert.deepEqual(JSON.parse(output), [
        'a{width:75px;font-size:1.9704vh;left:0.2667vw}',
        'a{width:75vw;font-size:1rem;left:1vw}',
        'a{width:4.7rem;font-size:1.0rem;left:1px}'
    ])
})

test('显式旧参数优先于项目默认项，同次调用的现代参数仍有最高优先级', async t => {
    const { file } = await workspace(t)
    const config = file(CONFIG_NAME)
    await fs.writeFile(config, '{"unit":"vw","width":375,"height":812,"trimZeros":true}')
    const css = 'a{height:80px}'
    const legacy = { config, replace: 'vh', divisor: 800 }
    assert.equal(convert(css, legacy), 'a{height:10vh}')
    assert.equal(convert(css, { ...legacy, unit: 'vw', width: 400 }), 'a{height:20vw}')
    assert.equal(convert(css, { config, unit: 'vh', divisor: 800 }), 'a{height:10vh}')
    assert.equal(convert(css, { config, replace: 'vw' }), 'a{height:21.3333vw}')
})

test('预览、单文件和目录共用项目与混合后缀，排除路径以配置目录为基准', async t => {
    const { file } = await workspace(t)
    await fs.writeFile(file(CONFIG_NAME), JSON.stringify({
        rules: { width: 'vw', 'font-size': { unit: 'rem', base: 20 } },
        width: 375, trimZeros: true, exclude: ['src/vendor/**', '**/*.min.css'], concurrency: 1
    }))
    const input = file('src', 'ui', 'a.css')
    const css = 'a{width:75px;font-size:24px}'
    const expected = 'a{width:20vw;font-size:1.2rem}'
    await fs.writeFile(input, css)
    await fs.mkdir(file('src', 'vendor'))
    await fs.writeFile(file('src', 'vendor', 'bad.css'), '.bad{')
    await fs.writeFile(file('src', 'ui', 'a.min.css'), '.bad{')
    const options = { path: file('src') }
    const results = []
    for await (const job of previewFiles(options)) results.push(job)
    assert.equal(results.length, 1)
    assert.equal(results[0].css, expected)
    assert.equal(results[0].target, file('src.mixed', 'ui', 'a.css'))
    assert.deepEqual(await convertDirectory(options), [results[0].target])
    assert.equal(await fs.readFile(results[0].target, 'utf8'), expected)
    const single = await convertFile({ path: input })
    assert.equal(single, file('src', 'ui', 'a.mixed.css'))
    assert.equal(await fs.readFile(single, 'utf8'), expected)
    await assert.rejects(convertFile({ path: file('src', 'vendor', 'bad.css') }), /已排除/)
    assert.deepEqual(preview(css, { config: file(CONFIG_NAME) }).changes.map(c => c.unit), ['vw', 'rem'])
})

test('配置排除目录时，直接处理其下的文件或子目录也会跳过，保留同名前缀的其他路径', async t => {
    const { dir, file } = await workspace(t)
    await fs.writeFile(file(CONFIG_NAME), '{"exclude":"src/ui"}')
    const input = file('src', 'ui', 'a.css')
    await fs.writeFile(input, 'a{width:16px}')
    await assert.rejects(convertFile({ path: input }), /已排除/)
    await assert.rejects(convertDirectory({ path: file('src', 'ui') }), /未找到 CSS/)
    const project = resolveProject({}, dir)
    assert.equal(project.excluded(file('src', 'ui', 'theme', 'b.css')), true)
    assert.equal(project.excluded(file('src', 'ui-kit', 'b.css')), false)
})

test('错误配置带文件名并在任何写入前失败，配置文件不会执行代码', async t => {
    const { dir, file } = await workspace(t)
    const config = file(CONFIG_NAME)
    await fs.writeFile(file('src', 'a.css'), 'a{width:75px}')
    for (const invalid of [
        '[1]', 'null', '{"width":', '{"heigth":812}', '{"concurrency":17}', '{"output":"dist"}',
        '{"rules":[{"property":"width","unit":"em"}]}', '{"rules":{"*":{"unit":"rem","precision":15}}}',
        '{"__proto__":{"unit":"rem"}}', 'require("node:fs").writeFileSync("unexpected", "oops")'
    ]) {
        await fs.writeFile(config, invalid)
        assert.throws(() => loadConfig({ cwd: dir }), /px-to-units\.config\.json/)
        await assert.rejects(convertDirectory({ path: file('src') }), /px-to-units\.config\.json/)
    }
    assert.deepEqual((await fs.readdir(dir)).sort(), [CONFIG_NAME, 'src'])
    assert.throws(() => loadConfig({ cwd: dir, config: 'missing.json' }), /missing\.json/)
    assert.throws(() => convert('a{width:24px}', { config: true }), /config/)
    assert.throws(() => loadConfig({ config: '' }), /config/)
    assert.equal((await convertDirectory({ path: file('src'), config: false })).length, 1)
})
