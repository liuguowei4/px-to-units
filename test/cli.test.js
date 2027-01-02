const test = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const pkg = require('../package.json')

const cli = path.resolve(__dirname, '../bin/cli.js')

test('npm 主命令和原命令指向同一个 CLI 入口', () => {
    assert.equal(pkg.name, 'px-to-units')
    assert.equal(pkg.bin['px-to-units'], 'bin/cli.js')
    assert.equal(pkg.bin['px-convert-vw'], pkg.bin['px-to-units'])
})

async function workspace(t) {
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'px-cli-'))
    t.after(() => fs.rm(cwd, { recursive: true, force: true }))
    return cwd
}

function run(cwd, ...args) {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', timeout: 15000 })
    assert.ifError(result.error)
    assert.notEqual(result.status, null, result.signal)
    return result
}

test('CLI 直接显示版本和帮助，无需输入文件', async t => {
    const cwd = await workspace(t)
    const version = run(cwd, '--version')
    assert.equal(version.status, 0, version.stderr)
    assert.equal(version.stdout.trim(), pkg.version)
    const help = run(cwd, '--help')
    assert.equal(help.status, 0, help.stderr)
    assert.equal(help.stdout.split(/\r?\n/, 1)[0], `${pkg.name} ${pkg.version}`)
    assert.match(help.stdout, /--unit/)
    assert.match(help.stdout, /--output/)
    assert.match(help.stdout, /--keep-small/)
    assert.match(help.stdout, /--no-keep-small/)
    assert.match(help.stdout, /--dry-run/)
    assert.match(help.stdout, /--diff/)
    assert.match(help.stdout, /--concurrency/)
    for (const flag of ['--watch', '--trim-zeros', '--strict-percent', '--percent-base', '--ignore-prop', '--exclude',
        'init', '--config', '--no-config', '--mixed', '--no-mixed', '--enhanced', '--explain']) {
        assert.ok(help.stdout.includes(flag))
    }
})

test('增强预设支持初始化与临时切换，诊断可搭配 diff 且始终只读', async t => {
    const cwd = await workspace(t)
    const config = path.join(cwd, 'px-to-units.config.json')
    const input = path.join(cwd, 'title.css')
    const css = '.title{line-height:24px;width:1px;border:2px solid;gap:75px}'
    await fs.writeFile(input, css)
    assert.equal(run(cwd, 'init', '--enhanced').status, 0)
    assert.equal(JSON.parse(await fs.readFile(config, 'utf8')).mixed, 'enhanced')
    const details = run(cwd, 'title.css', '--explain', '--diff')
    assert.equal(details.status, 0, details.stderr)
    assert.match(details.stdout, /1:20 line-height +24px → 1.5rem · enhanced:line-height · 基准 16px/)
    assert.match(details.stdout, /1px 保留 · 细线保护/)
    assert.match(details.stdout, /2px 保留 · 规则指定保留 · enhanced:border\*/)
    assert.match(details.stdout, /75px → 20vw · 全局单位/)
    assert.match(details.stdout, /\+\.title\{line-height:1\.5rem/)
    assert.match(run(cwd, 'title.css', '--mixed', '--explain').stdout, /24px → 6\.4vw/)
    assert.match(run(cwd, '.', '--enhanced', '--explain', '--ignore-selector', '.title', '-o', 'out').stdout,
        /24px 保留 · 选择器已排除/)
    assert.deepEqual((await fs.readdir(cwd)).sort(), ['px-to-units.config.json', 'title.css'])
    assert.equal(await fs.readFile(input, 'utf8'), css)
    for (const flags of [['--mixed', '--enhanced'], ['--no-mixed', '--enhanced'], ['--explain', '--watch']]) {
        const invalid = run(cwd, 'title.css', ...flags)
        assert.notEqual(invalid.status, 0)
        assert.match(invalid.stderr, /不能和/)
    }
    const write = run(cwd, 'title.css', '--enhanced', '--no-config', '--trim-zeros')
    assert.equal(write.status, 0, write.stderr)
    assert.match(await fs.readFile(path.join(cwd, 'title.mixed.css'), 'utf8'), /line-height:1\.5rem/)
})

test('init 创建可直接使用的项目配置，不覆盖现有文件，也不接受转换参数', async t => {
    const cwd = await workspace(t)
    const filename = path.join(cwd, 'px-to-units.config.json')
    const first = run(cwd, 'init')
    assert.equal(first.status, 0, first.stderr)
    const config = JSON.parse(await fs.readFile(filename, 'utf8'))
    assert.equal(config.mixed, true)
    await fs.writeFile(path.join(cwd, 'a.css'), '.card{width:75px;height:406px;font-size:16px;border:2px solid}')
    const preview = run(cwd, 'a.css', '--diff')
    assert.equal(preview.status, 0, preview.stderr)
    assert.match(preview.stdout, /a\.mixed\.css/)
    assert.match(preview.stdout, /\+\.card\{width:20vw;height:50vh;font-size:1rem;border:2px solid\}/)
    await fs.writeFile(filename, JSON.stringify({ ...config, mixed: false }))
    const single = run(cwd, 'a.css', '--diff')
    assert.equal(single.status, 0, single.stderr)
    assert.match(single.stdout, /a\.vw\.css/)
    assert.match(single.stdout, /font-size:4\.2667vw;border:0\.5333vw solid/)
    await fs.writeFile(filename, '{"width":600}')
    assert.notEqual(run(cwd, 'init').status, 0)
    assert.equal(await fs.readFile(filename, 'utf8'), '{"width":600}')
    assert.notEqual(run(cwd, 'init', '--config', 'a.css').status, 0)
    assert.notEqual(run(cwd, 'init', '--config', 'extra.json', '--dry-run').status, 0)
    assert.equal(run(cwd, 'init', '--config', 'extra.json').status, 0)
})

test('混合预设可以直接使用，显式配置从命令工作目录解析，CLI 未指定的开关保持项目设置', async t => {
    const cwd = await workspace(t)
    await fs.mkdir(path.join(cwd, 'src'))
    await fs.writeFile(path.join(cwd, 'src', 'a.css'), 'a{width:75px;font-size:16px;left:1px;--size:32px}')
    await fs.writeFile(path.join(cwd, 'src', 'px-to-units.config.json'), '{"unit":"rem","trimZeros":true}')
    await fs.writeFile(path.join(cwd, 'other.json'), JSON.stringify({
        width: 320, keepSmall: false, trimZeros: true, convertCustomProperties: false,
        rules: { 'font-size': 'rem' }
    }))
    const preview = (...args) => {
        const result = run(cwd, 'src/a.css', '--diff', ...args)
        assert.equal(result.status, 0, result.stderr)
        return result.stdout.split(/\r?\n/).find(line => line.startsWith('+a{'))
    }
    assert.equal(preview(), '+a{width:4.6875rem;font-size:1rem;left:1px;--size:2rem}')
    assert.equal(preview('--no-config', '--mixed', '-w', '375', '--trim-zeros'),
        '+a{width:20vw;font-size:1rem;left:1px;--size:8.5333vw}')
    assert.equal(preview('-c', 'other.json', '-w', '100'), '+a{width:75vw;font-size:1rem;left:1vw;--size:32px}')
    assert.equal(preview('-c', 'other.json', '--no-mixed', '--keep-small', '--no-trim-zeros', '--custom-properties'),
        '+a{width:23.4375vw;font-size:5.0000vw;left:1px;--size:10.0000vw}')
})

test('CLI 拒绝缺少输入路径、无效单位、无效数值和未知选项', async t => {
    const cwd = await workspace(t)
    await fs.writeFile(path.join(cwd, 'a.css'), '.a{width:12px}')
    for (const args of [
        [],
        ['a.css', '--unit', 'vww'],
        ['a.css', '--width', '0'],
        ['a.css', '--precision', 'abc'],
        ['a.css', '--keep-small', '--no-keep-small'],
        ['a.css', '--mixed', '--no-mixed'],
        ['a.css', '--config', 'custom.json', '--no-config'],
        ['a.css', '--config', 'missing.json'],
        ['a.css', '--concurrency', '0'],
        ['a.css', '--concurrency', '17', '--dry-run'],
        ['a.css', '--concurrency', '2.5', '--diff'],
        ['a.css', '--concurrency', '2x'],
        ['a.css', '--watch', '--dry-run'],
        ['a.css', '--watch', '--diff'],
        ['a.css', '--watch', '-o', 'a.css'],
        ['a.css', '--exclude', '*.css'],
        ['a.css', '--min-px', '8', '--max-px', '4'],
        ['a.css', '--percent-base', '0'],
        ['a.css', '--unknown']
    ]) {
        assert.notEqual(run(cwd, ...args).status, 0, args.join(' '))
    }
    assert.deepEqual(await fs.readdir(cwd), ['a.css'])
})

test('CLI 接受含空格的路径，按指定宽度生成同目录的 .vw.css', async t => {
    const cwd = await workspace(t)
    const input = path.join(cwd, 'my card.css')
    await fs.writeFile(input, '.card{width:17px}')
    const result = run(cwd, 'my card.css', '--width', '375')
    assert.equal(result.status, 0, result.stderr)
    assert.equal(await fs.readFile(path.join(cwd, 'my card.vw.css'), 'utf8'), '.card{width:4.5333vw}')
    assert.equal(await fs.readFile(input, 'utf8'), '.card{width:17px}')
})

test('CLI 按指定基准和精度将 rem 结果写入指定文件', async t => {
    const cwd = await workspace(t)
    await fs.writeFile(path.join(cwd, 'a.css'), '.a{margin:21px}')
    const result = run(cwd, 'a.css', '--unit', 'rem', '--base', '16', '--precision', '2', '--output', 'out.css')
    assert.equal(result.status, 0, result.stderr)
    assert.equal(await fs.readFile(path.join(cwd, 'out.css'), 'utf8'), '.a{margin:1.31rem}')
})

test('CLI 默认和 --keep-small 均保留细线，--no-keep-small 也转换非零小数和负值', async t => {
    const cwd = await workspace(t)
    await fs.writeFile(path.join(cwd, 'a.css'), '.a{margin:1px -.5px 0px 2px}')
    for (const flags of [[], ['--keep-small'], ['--no-keep-small']]) {
        const output = `out${flags.join('')}.css`
        const result = run(cwd, 'a.css', '-u', 'rem', '-b', '10', '-p', '2', '-o', output, ...flags)
        assert.equal(result.status, 0, result.stderr)
        assert.equal(result.stderr, '')
        const expected = flags.includes('--no-keep-small') ? '0.10rem -0.05rem' : '1px -.5px'
        assert.equal(await fs.readFile(path.join(cwd, output), 'utf8'), `.a{margin:${expected} 0px 0.20rem}`)
    }
})

test('CLI --no-keep-small 适用于子目录内的文件', async t => {
    const cwd = await workspace(t)
    await fs.mkdir(path.join(cwd, 'src', 'nested'), { recursive: true })
    await fs.writeFile(path.join(cwd, 'src', 'nested', 'a.css'), '.a{border:1px solid}')
    const result = run(cwd, '--no-keep-small', 'src', '-w', '100')
    assert.equal(result.status, 0, result.stderr)
    assert.equal(await fs.readFile(path.join(cwd, 'src.vw', 'nested', 'a.css'), 'utf8'), '.a{border:1.0000vw solid}')
})

test('CLI 在标准错误中定位不支持百分比的边框，继续转换宽度', async t => {
    const cwd = await workspace(t)
    await fs.writeFile(path.join(cwd, 'a.css'), '.a{\n  border: 2px solid;\n  width: 25px;\n}')
    const result = run(cwd, 'a.css', '-u', '%', '-w', '100')
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stderr, /a\.css:2:\d+ .*百分比/)
    assert.doesNotMatch(result.stdout, /警告/)
    assert.equal(await fs.readFile(path.join(cwd, 'a.percent.css'), 'utf8'), '.a{\n  border: 2px solid;\n  width: 25.0000%;\n}')
})

test('CLI 批量转换时保留会舍入为零的非零值，整批最多显示十条警告和省略数量', async t => {
    const cwd = await workspace(t)
    const css = '.a{left:-2px}\n'.repeat(6)
    await fs.mkdir(path.join(cwd, 'src'))
    for (const file of ['a.css', 'b.css']) await fs.writeFile(path.join(cwd, 'src', file), css)
    const result = run(cwd, 'src', '-p', '0')
    assert.equal(result.status, 0, result.stderr)
    const warnings = result.stderr.trim().split(/\r?\n/)
    assert.equal(warnings.length, 11)
    assert.match(warnings.pop(), /2 条警告未显示/)
    for (const warning of warnings) assert.match(warning, /[ab]\.css:\d+:\d+ .*舍入为零/)
    assert.equal(await fs.readFile(path.join(cwd, 'src.vw', 'a.css'), 'utf8'), css)
})

test('CLI 按指定高度批量转换为 vh，保留目录层级和文件名', async t => {
    const cwd = await workspace(t)
    await fs.mkdir(path.join(cwd, 'src', 'nested'), { recursive: true })
    await fs.writeFile(path.join(cwd, 'src', 'a.css'), '.a{height:20px}')
    await fs.writeFile(path.join(cwd, 'src', 'nested', 'a.css'), '.b{height:13px}')
    const result = run(cwd, 'src', '--unit', 'vh', '--height', '900', '--output', 'dist', '--concurrency', '2')
    assert.equal(result.status, 0, result.stderr)
    assert.equal(await fs.readFile(path.join(cwd, 'dist', 'a.css'), 'utf8'), '.a{height:2.2222vh}')
    assert.equal(await fs.readFile(path.join(cwd, 'dist', 'nested', 'a.css'), 'utf8'), '.b{height:1.4444vh}')
})

test('CLI 重复执行时以非零状态退出，保留已有输出', async t => {
    const cwd = await workspace(t)
    await fs.writeFile(path.join(cwd, 'a.css'), '.a{width:24px}')
    const first = run(cwd, 'a.css')
    assert.equal(first.status, 0, first.stderr)
    const output = path.join(cwd, 'a.vw.css')
    await fs.writeFile(output, '/* 已修改 */')
    assert.notEqual(run(cwd, 'a.css').status, 0)
    assert.equal(await fs.readFile(output, 'utf8'), '/* 已修改 */')
})

test('--dry-run 列出路径、转换数和保留警告，不显示内容或创建父目录', async t => {
    const cwd = await workspace(t)
    const source = '.card{width:75px; border:2px solid; padding:1px}'
    const file = path.join(cwd, 'my card.css')
    await fs.writeFile(file, source)
    const result = run(cwd, '--dry-run', 'my card.css', '-u', '%', '-w', '375', '-o', 'dist/out.css')
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /预览.*不写入/)
    assert.match(result.stdout, /my card\.css.*dist[/\\]out\.css.*转换 1 处.*1 条警告/)
    assert.doesNotMatch(result.stdout, /\.card|75px|20\.0000%/)
    assert.match(result.stderr, /my card\.css:1:\d+ .*百分比/)
    assert.deepEqual(await fs.readdir(cwd), ['my card.css'])
    assert.equal(await fs.readFile(file, 'utf8'), source)
})

test('--diff 默认只预览，用行号和 +/- 展示变化，保留原文件 BOM 和 CRLF', async t => {
    const cwd = await workspace(t)
    const input = path.join(cwd, 'a.css')
    const source = '\uFEFF.a { width: 96px;\r\n  margin: 48px -24px;\r\n  color: red;\r\n  padding: 1px;\r\n}'
    await fs.writeFile(input, source)
    const args = ['a.css', '-u', 'rem', '-p', '1', '--no-keep-small']
    const result = run(cwd, ...args, '--diff')
    assert.equal(result.status, 0, result.stderr)
    const lines = result.stdout.split(/\r?\n/)
    assert.ok(lines.some(line => /^--- .*a\.css$/.test(line)))
    assert.ok(lines.some(line => /^\+\+\+ .*a\.rem\.css$/.test(line)))
    assert.ok(lines.includes('@@ -1,2 +1,2 @@'))
    assert.ok(lines.includes('@@ -4,1 +4,1 @@'))
    assert.ok(lines.includes('-.a { width: 96px;'))
    assert.ok(lines.includes('-  margin: 48px -24px;'))
    assert.doesNotMatch(result.stdout, /color:|\uFEFF/)
    assert.match(result.stdout, /转换 4 处/)
    assert.deepEqual(await fs.readdir(cwd), ['a.css'])
    assert.equal(await fs.readFile(input, 'utf8'), source)

    const written = run(cwd, ...args)
    assert.equal(written.status, 0, written.stderr)
    const output = await fs.readFile(path.join(cwd, 'a.rem.css'), 'utf8')
    const expected = output.slice(1).split('\r\n')
    assert.deepEqual(lines.filter(line => /^\+[^+]/.test(line)).map(line => line.slice(1)),
        [expected[0], expected[1], expected[3]])
})

test('目录预览提示已有目标、忽略输出子树，按顺序汇总变化和未改动的文件', async t => {
    const cwd = await workspace(t)
    const src = path.join(cwd, 'src')
    const out = path.join(src, 'dist')
    await fs.mkdir(out, { recursive: true })
    await fs.mkdir(path.join(src, 'nested'))
    await fs.writeFile(path.join(src, 'a.css'), '.a{width:96px;left:-2px}')
    await fs.writeFile(path.join(src, 'nested', 'b.css'), '.b{border:1px solid}')
    await fs.writeFile(path.join(out, 'a.css'), '/* 已有输出 */')
    const args = ['src', '-o', 'src/dist', '-p', '0', '--dry-run', '--diff']
    const first = run(cwd, ...args, '--concurrency', '1')
    const second = run(cwd, ...args, '--concurrency=16')
    assert.equal(first.status, 0, first.stderr)
    assert.equal(second.status, 0, second.stderr)
    assert.equal(first.stdout, second.stdout)
    assert.match(first.stdout, /a\.css.*目标已存在.*拒绝覆盖/)
    assert.match(first.stdout, /b\.css.*无变化/)
    assert.doesNotMatch(first.stdout, /已有输出|\.b\{/)
    assert.match(first.stdout, /共 2 个 CSS 文件，1 个有变化，转换 1 处，1 条警告/)
    assert.match(first.stderr, /舍入为零/)
    assert.deepEqual(await fs.readdir(out), ['a.css'])
    assert.equal(await fs.readFile(path.join(out, 'a.css'), 'utf8'), '/* 已有输出 */')
})

test('转义单位吞掉换行时差异范围正确，后续相同的行不重复输出', async t => {
    const cwd = await workspace(t)
    await fs.writeFile(path.join(cwd, 'a.css'), 'a{\n  width:192p\\78\n  ;\n  color:red;\n}')
    const result = run(cwd, 'a.css', '--diff')
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /@@ -2,2 \+2,1 @@/)
    assert.match(result.stdout, /\+  width:10\.0000vw/)
    assert.doesNotMatch(result.stdout, /color:red/)
})

test('预览遇到 CSS 错误返回非零退出码且无写入', async t => {
    const cwd = await workspace(t)
    const dir = path.join(cwd, 'src')
    await fs.mkdir(dir)
    await fs.writeFile(path.join(dir, 'a.css'), 'a{width:24px}')
    await fs.writeFile(path.join(dir, 'b.css'), 'b{')
    const result = run(cwd, 'src', '--diff')
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /b\.css/)
    assert.deepEqual(await fs.readdir(cwd), ['src'])
})

test('CLI 支持组合筛选、重复选项、注释、尺寸范围和小数去尾零', async t => {
    const cwd = await workspace(t)
    const source = '.logo{margin:32px}a{--gap:24px;/* px-to-units-ignore-next */width:64px;' +
        'margin:2px -8px 24px 48px;border:4px solid;height:24px;left:8px}'
    await fs.writeFile(path.join(cwd, 'a.css'), source)
    const result = run(cwd, 'a.css', '-u', 'rem', '--trim-zeros', '--no-custom-properties',
        '--ignore-selector', '.logo', '--ignore-prop', 'border*', '--ignore-prop', 'height',
        '--include-prop', '*', '--min-px', '8', '--max-px', '24')
    assert.equal(result.status, 0, result.stderr)
    assert.equal(await fs.readFile(path.join(cwd, 'a.rem.css'), 'utf8'),
        source.replace('-8px 24px', '-0.5rem 1.5rem').replace('left:8px', 'left:0.5rem'))
})

test('目录排除规则同时应用于预览与写入，百分比严格模式提示具体位置和参考宽度', async t => {
    const cwd = await workspace(t)
    const src = path.join(cwd, 'src')
    await fs.mkdir(path.join(src, 'vendor'), { recursive: true })
    await fs.writeFile(path.join(src, 'vendor', 'bad.css'), 'bad{')
    await fs.writeFile(path.join(src, 'b.min.css'), 'bad{')
    await fs.writeFile(path.join(src, 'a.css'), 'a{width:24px;height:24px}')
    const args = ['src', '-u', '%', '--percent-base', '120', '--strict-percent', '--trim-zeros',
        '--exclude', 'vendor/**', '--exclude', '**/*.min.css']
    const diff = run(cwd, ...args, '--diff')
    assert.equal(diff.status, 0, diff.stderr)
    assert.match(diff.stderr, /a\.css:1:21 .*120px.*严格/)
    assert.match(diff.stdout, /\+a\{width:20%;height:24px\}/)
    assert.match(diff.stdout, /共 1 个 CSS 文件，1 个有变化，转换 1 处，1 条警告/)
    const result = run(cwd, ...args)
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(await fs.readdir(src + '.percent'), ['a.css'])
    assert.equal(await fs.readFile(path.join(src + '.percent', 'a.css'), 'utf8'), 'a{width:20%;height:24px}')
})
