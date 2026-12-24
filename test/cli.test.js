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
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' })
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
    const result = run(cwd, 'src', '--unit', 'vh', '--height', '900', '--output', 'dist')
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
