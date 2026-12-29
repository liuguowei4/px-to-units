const test = require('node:test')
const assert = require('node:assert/strict')
const { convert, preview, previewFiles, convertDirectory } = require('px-to-units')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')

test('预览按原文位置列出改动，警告也只回调一次', () => {
    const source = '\uFEFFa{margin:192px /* A */ 96px;\r\n border:2px solid; width:8px}'
    const options = { unit: '%', precision: 0 }
    const warnings = []
    const result = preview(source, { ...options, onWarning: warning => warnings.push(warning) })
    assert.equal(result.css, convert(source, options))
    assert.equal(result.css, source.replace('192px', '10%').replace('96px', '5%'))
    assert.equal(result.count, 2)
    assert.deepEqual(result.changes, [
        { property: 'margin', before: '192px', after: '10%', line: 1, column: 10 },
        { property: 'margin', before: '96px', after: '5%', line: 1, column: 24 }
    ])
    assert.deepEqual(result.warnings, warnings)
    assert.deepEqual(warnings.map(w => [w.code, w.line, w.column]), [
        ['UNSUPPORTED_PERCENTAGE', 2, 9],
        ['ROUNDED_TO_ZERO', 2, 26]
    ])
})

test('没有字面 px 时仍验证 CSS、识别转义单位，未更改的内容保持原样', () => {
    for (const css of ['', '\uFEFFa{color:red}\r\n', 'a{margin:0px 1px;content:"12px"}']) {
        assert.deepEqual(preview(css), { css, count: 0, changes: [], warnings: [] })
    }
    assert.throws(() => preview('a{color:red'), { name: 'CssSyntaxError' })
    const result = preview('a{width:32p\\78}', { unit: 'rem', precision: 0 })
    assert.deepEqual(result.changes, [
        { property: 'width', before: '32p\\78', after: '2rem', line: 1, column: 9 }
    ])
})

async function workspace(t) {
    const parent = path.resolve(os.tmpdir())
    const dir = await fs.mkdtemp(path.join(parent, 'px-preview-'))
    t.after(async () => {
        assert.equal(path.dirname(dir), parent)
        assert.ok(path.basename(dir).startsWith('px-preview-'))
        await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 })
    })
    return fs.realpath(dir)
}

async function collect(options) {
    const results = []
    for await (const file of previewFiles(options)) results.push(file)
    return results
}

test('单文件预览使用相同的默认目标名，报告已存在的文件并保留内容', async t => {
    const dir = await workspace(t)
    const input = path.join(dir, 'a.min.css')
    const target = path.join(dir, 'a.min.percent.css')
    const source = 'a{width:96px;border:2px solid}'
    await fs.writeFile(input, source)
    await fs.writeFile(target, '/* edited */')
    const warnings = []
    const result = await collect({ path: input, unit: '%', onWarning: w => warnings.push(w) })
    assert.deepEqual(result, [{
        input, target, exists: true, source, css: convert(source, { unit: '%' }), count: 1, warningCount: 1
    }])
    assert.deepEqual(warnings.map(w => w.file), [input])
    assert.equal(await fs.readFile(target, 'utf8'), '/* edited */')
})

test('目录的预览内容、路径和警告顺序与正式转换一致，不受并发数影响', async t => {
    const dir = await workspace(t)
    const output = path.join(dir, 'dist')
    for (const name of ['c', 'b', 'a']) {
        await fs.writeFile(path.join(dir, name + '.css'), name + '{width:75px;left:2px}')
    }
    const options = { path: dir, output, precision: 0 }
    const warnings = []
    const result = await collect({ ...options, concurrency: 16, onWarning: w => warnings.push(w) })
    assert.deepEqual(result, await collect({ ...options, concurrency: 1 }))
    assert.deepEqual(result.map(f => path.basename(f.input)), ['a.css', 'b.css', 'c.css'])
    assert.deepEqual(warnings.map(w => w.file), result.map(f => f.input))
    assert.ok(result.every(f => !f.exists && f.count === 1 && f.warningCount === 1))
    await assert.rejects(fs.stat(output), { code: 'ENOENT' })
    const actual = []
    const files = await convertDirectory({ ...options, concurrency: 2, onWarning: w => actual.push(w) })
    assert.deepEqual(actual, warnings)
    assert.deepEqual(files, result.map(f => f.target))
    for (const file of result) assert.equal(await fs.readFile(file.target, 'utf8'), file.css)
})

test('预览和正式转换都拒绝无效的并发数', async () => {
    for (const concurrency of [0, 17, 1.5, '4', NaN]) {
        const options = { path: 'missing', concurrency }
        await assert.rejects(collect(options), /concurrency/)
        await assert.rejects(convertDirectory(options), /concurrency/)
    }
})

test('百分比预览记录去尾零后的值和原位置，过滤掉的声明不会告警', () => {
    const css = 'a{width:24px;left:75px;height:24px;outline:24px}'
    const result = preview(css, { unit: '%', percentBase: 300, strictPercent: true, trimZeros: true, ignoreProperties: 'outline' })
    assert.deepEqual(result.changes.map(c => [c.after, c.column]), [['8%', 9], ['25%', 19]])
    assert.equal(result.warnings.length, 1)
    assert.equal(result.warnings[0].property, 'height')
    assert.equal(result.css, 'a{width:8%;left:25%;height:24px;outline:24px}')
})

test('目录排除匹配相对路径，支持嵌套目录、点文件和 Windows 分隔符', async t => {
    const dir = await workspace(t)
    const nested = path.join(dir, 'ui')
    await fs.mkdir(nested)
    await fs.writeFile(path.join(dir, 'a.css'), 'a{width:24px}')
    await fs.writeFile(path.join(nested, '.skip.css'), 'bad{')
    const options = { path: dir, output: path.join(dir, 'out'), exclude: 'ui\\*.css' }
    const result = await collect(options)
    assert.deepEqual(result.map(f => path.basename(f.input)), ['a.css'])
    assert.deepEqual(await convertDirectory(options), result.map(f => f.target))
    for (const exclude of [null, 7, ' ', [false]]) {
        await assert.rejects(collect({ ...options, exclude }), /exclude/)
    }
})
