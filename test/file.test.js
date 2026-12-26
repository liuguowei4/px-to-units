const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { writeFileSync } = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { convertFile, convertDirectory } = require('..')

const css = '\uFEFF.card { width: 192px; }\r\n'

async function fixture(t, content = css) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'px-to-units-'))
    t.after(() => fs.rm(dir, { recursive: true, force: true }))
    const input = path.join(dir, 'card.min.css')
    await fs.writeFile(input, content)
    return { dir, input }
}

test('默认在源文件旁生成新文件，保留原文、BOM 和换行符', async t => {
    const { dir, input } = await fixture(t)
    const output = await convertFile({ path: input })
    assert.equal(output, path.join(dir, 'card.min.vw.css'))
    assert.equal(await fs.readFile(output, 'utf8'), css.replace('192px', '10.0000vw'))
    assert.equal(await fs.readFile(input, 'utf8'), css)
})

test('支持自定义输出、设计稿宽度和单位', async t => {
    const { dir, input } = await fixture(t)
    const output = path.join(dir, 'custom.css')
    await convertFile({ path: input, output, divisor: '384', replace: '%' })
    assert.equal(await fs.readFile(output, 'utf8'), css.replace('192px', '50.0000%'))
})

test('拒绝覆盖源文件或已有输出', async t => {
    const { dir, input } = await fixture(t)
    const existing = path.join(dir, 'card.min.vw.css')
    await fs.writeFile(existing, '/* 手工修改的内容 */')
    await assert.rejects(convertFile({ path: input, output: input }), { code: 'EEXIST' })
    await assert.rejects(convertFile({ path: input }), { code: 'EEXIST' })
    assert.equal(await fs.readFile(existing, 'utf8'), '/* 手工修改的内容 */')
    assert.equal(await fs.readFile(input, 'utf8'), css)
})

test('文件读取失败或配置无效时不产生输出', async t => {
    const { dir, input } = await fixture(t)
    await assert.rejects(convertFile({ path: path.join(dir, 'missing.css') }), { code: 'ENOENT' })
    await assert.rejects(convertFile({ path: input, divisor: 0 }), /divisor/)
    await assert.rejects(convertFile({ path: input, replace: '' }), /replace/)
    await assert.rejects(convertFile({ path: input, output: ' ' }), /output/)
    assert.deepEqual(await fs.readdir(dir), [path.basename(input)])
})

test('CSS 解析失败时不改源文件或创建输出', async t => {
    const broken = '.box { padding: 20px;'
    const { dir, input } = await fixture(t, broken)
    await assert.rejects(convertFile({ path: input }), { name: 'CssSyntaxError' })
    assert.equal(await fs.readFile(input, 'utf8'), broken)
    assert.deepEqual(await fs.readdir(dir), [path.basename(input)])
})

test('单文件自动创建输出父目录，百分比默认使用 percent 后缀', async t => {
    const { dir, input } = await fixture(t)
    const output = path.join(dir, 'preview', 'style.css')
    await convertFile({ path: input, output, unit: 'rem', base: 24, precision: 0 })
    assert.equal(await fs.readFile(output, 'utf8'), css.replace('192px', '8rem'))
    const percent = await convertFile({ path: input, unit: '%' })
    assert.equal(percent, path.join(dir, 'card.min.percent.css'))
})

test('批量转换同级输出目录，保留原目录结构并跳过依赖和非 CSS 文件', async t => {
    const { dir } = await fixture(t)
    const src = path.join(dir, 'src.styles')
    const dest = path.join(dir, 'src.styles.rem')
    for (const name of ['组件', '.git', 'node_modules']) {
        const folder = path.join(src, name)
        await fs.mkdir(folder, { recursive: true })
        await fs.writeFile(path.join(folder, 'card.CSS'), css)
    }
    await fs.writeFile(path.join(src, 'app.scss'), '/* 不处理 */')
    const results = await convertDirectory({ path: src, unit: 'rem', base: 24, precision: 2 })
    assert.deepEqual(results, [path.join(dest, '组件', 'card.CSS')])
    assert.equal(await fs.readFile(results[0], 'utf8'), css.replace('192px', '8.00rem'))
    assert.deepEqual(await fs.readdir(dest), ['组件'])
})

test('输出目录可在输入目录内，跳过已有输出目录，禁止写回原目录', async t => {
    const { dir, input } = await fixture(t)
    const output = path.join(dir, 'dist')
    await fs.mkdir(output)
    await fs.mkdir(path.join(dir, 'images'))
    await fs.writeFile(path.join(output, 'images'), '/* 与空目录同名 */')
    await fs.writeFile(path.join(output, 'previous.css'), '.other{color:red}')
    const results = await convertDirectory({ path: dir, output })
    assert.deepEqual(results, [path.join(output, path.basename(input))])
    assert.equal(await fs.readFile(input, 'utf8'), css)
    await assert.rejects(convertDirectory({ path: dir, output: dir }), /目录/)
})

test('批量转换发现输出冲突或 CSS 解析失败时，不写入其他文件', async t => {
    const { dir } = await fixture(t)
    const output = path.join(dir, 'dist')
    const broken = path.join(dir, 'z.css')
    await fs.writeFile(broken, '.z{')
    const file = await fs.realpath(broken)
    await assert.rejects(convertDirectory({ path: dir, output }), { name: 'CssSyntaxError', file })
    await assert.rejects(fs.stat(output), { code: 'ENOENT' })
    await fs.writeFile(broken, css)
    await fs.mkdir(output)
    await fs.writeFile(path.join(output, 'z.css'), '/* 保留 */')
    await assert.rejects(convertDirectory({ path: dir, output }), { code: 'EEXIST' })
    assert.deepEqual(await fs.readdir(output), ['z.css'])
    assert.equal(await fs.readFile(path.join(output, 'z.css'), 'utf8'), '/* 保留 */')
})

test('没有 CSS 文件时提示输入目录，不生成空输出', async t => {
    const { dir } = await fixture(t)
    const input = path.join(dir, 'empty')
    await fs.mkdir(input)
    await assert.rejects(convertDirectory({ path: input }), /empty/)
    await assert.rejects(fs.stat(input + '.vw'), { code: 'ENOENT' })
})

test('超过缓存预算的结果会暂存，后续解析出错和正常完成后均清理', async t => {
    const large = '/*' + '中'.repeat(1500000) + '*/a{width:192px}'
    const { dir, input } = await fixture(t, large)
    const output = path.join(dir, 'out')
    const options = { path: dir, output, concurrency: 1 }
    const last = path.join(dir, 'z.css')
    await fs.writeFile(last, 'z{')
    t.mock.method(os, 'tmpdir', () => dir)
    const makeTemp = t.mock.method(fs, 'mkdtemp')
    await assert.rejects(convertDirectory(options), { name: 'CssSyntaxError' })
    assert.equal(makeTemp.mock.callCount(), 1)
    assert.deepEqual(await fs.readdir(dir), [path.basename(input), 'z.css'])

    await fs.writeFile(last, css)
    const [first, second] = await convertDirectory(options)
    assert.equal(makeTemp.mock.callCount(), 2)
    assert.equal(await fs.readFile(first, 'utf8'), large.replace('192px', '10.0000vw'))
    assert.equal(await fs.readFile(second, 'utf8'), css.replace('192px', '10.0000vw'))
    assert.deepEqual(await fs.readdir(dir), [path.basename(input), 'out', 'z.css'])
})

test('预检后有其他进程创建目标时，从暂存文件复制也不会覆盖', async t => {
    const large = '/*' + 'x'.repeat(4 * 1024 * 1024) + '*/a{width:192px;border:2px solid}'
    const { dir, input } = await fixture(t, large)
    const output = path.join(dir, 'out')
    await fs.mkdir(output)
    t.mock.method(os, 'tmpdir', () => dir)
    const target = path.join(output, path.basename(input))
    await assert.rejects(convertDirectory({
        path: dir, output, unit: '%',
        onWarning() { writeFileSync(target, '/* other process */', { flag: 'wx' }) }
    }), { code: 'EEXIST' })
    assert.equal(await fs.readFile(target, 'utf8'), '/* other process */')
    assert.deepEqual(await fs.readdir(dir), [path.basename(input), 'out'])
})
