const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { loadConfig } = require('px-to-units')
const { CONFIG_NAME, resolveProject } = require('../src/config')

function workspace(t) {
    const parent = path.resolve(os.tmpdir())
    const root = fs.mkdtempSync(path.join(parent, 'px-cache-'))
    t.after(() => {
        assert.equal(path.dirname(root), parent)
        assert.ok(path.basename(root).startsWith('px-cache-'))
        fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 })
    })
    return root
}

function trackStableReads(t, root) {
    // 将时钟移到文件稳定之后，不依赖测试机器的时间戳精度和运行速度。
    const now = Date.now() + 60000
    t.mock.method(Date, 'now', () => now)
    const read = fs.readFileSync
    const reads = []
    t.mock.method(fs, 'readFileSync', (file, ...args) => {
        if (typeof file === 'string' && path.dirname(file) === root) reads.push(file)
        return read(file, ...args)
    })
    return reads
}

test('自动查找和显式路径复用已校验的配置，返回结果和旧参数覆盖互不污染', t => {
    const cwd = workspace(t)
    const config = path.join(cwd, CONFIG_NAME)
    const original = {
        unit: 'vw', width: 375, height: 812, exclude: ['vendor'],
        rules: [{ property: ['padding*', 'margin*'], unit: 'rem' }]
    }
    fs.writeFileSync(config, JSON.stringify(original))
    const reads = trackStableReads(t, cwd)
    const first = loadConfig({ cwd })
    first.options.rules[0].property[0] = '*'
    first.options.exclude.push('src')
    const next = resolveProject({ config, divisor: 800, replace: 'vh' })
    assert.equal(next.options.width, undefined)
    assert.equal(next.excluded(path.join(cwd, 'src', 'a.css')), false)
    next.options.rules[0].unit = false
    assert.deepEqual(loadConfig({ config }), { filename: config, options: original })
    assert.deepEqual(reads, [config])
})

test('等长快速改写在时间戳完全相同时仍生效，稳定后再核对一次', t => {
    const cwd = workspace(t)
    const config = path.join(cwd, CONFIG_NAME)
    fs.writeFileSync(config, '{"base":16}')
    const stamp = fs.statSync(config, { bigint: true })
    const stat = fs.statSync
    t.mock.method(fs, 'statSync', (file, ...args) => file === config ? stamp : stat(file, ...args))
    let now = Number(stamp.mtimeMs)
    t.mock.method(Date, 'now', () => now)
    assert.equal(loadConfig({ cwd }).options.base, 16)
    fs.writeFileSync(config, '{"base":18}')
    assert.equal(loadConfig({ cwd }).options.base, 18)
    fs.writeFileSync(config, '{"base":20}')
    now += 3000
    assert.equal(loadConfig({ cwd }).options.base, 20)
})

test('连续改写和错误配置修正后均读取最新结果', t => {
    const cwd = workspace(t)
    const config = path.join(cwd, CONFIG_NAME)
    for (let base = 10; base < 30; base++) {
        fs.writeFileSync(config, JSON.stringify({ base }))
        assert.equal(loadConfig({ cwd }).options.base, base)
    }
    fs.writeFileSync(config, '{"base":-1}')
    assert.throws(() => loadConfig({ cwd }), /base/)
    fs.writeFileSync(config, '{"base":24}')
    assert.equal(loadConfig({ cwd }).options.base, 24)
})

test('稳定的配置即使被等长、相同修改时间的文件原子替换也能失效', t => {
    const cwd = workspace(t)
    const config = path.join(cwd, CONFIG_NAME)
    const replacement = path.join(cwd, 'new.json')
    fs.writeFileSync(config, '{"base":24}')
    fs.writeFileSync(replacement, '{"base":32}')
    const modified = new Date('2024-01-01')
    for (const file of [config, replacement]) fs.utimesSync(file, modified, modified)
    const reads = trackStableReads(t, cwd)
    assert.equal(loadConfig({ cwd }).options.base, 24)
    fs.renameSync(replacement, config)
    assert.equal(loadConfig({ cwd }).options.base, 32)
    assert.deepEqual(reads, [config, config])
})

test('配置增删后重找最近文件，工作区边界和不同项目互不影响', t => {
    const root = workspace(t)
    const cwd = path.join(root, 'a')
    const other = path.join(root, 'b')
    fs.mkdirSync(cwd)
    fs.mkdirSync(other)
    const config = path.join(cwd, CONFIG_NAME)
    fs.writeFileSync(path.join(root, CONFIG_NAME), '{"base":16}')
    fs.writeFileSync(path.join(other, CONFIG_NAME), '{"base":20}')
    assert.equal(loadConfig({ cwd }).options.base, 16)
    assert.equal(resolveProject({}, cwd, cwd).filename, undefined)
    fs.writeFileSync(config, '{"base":24}')
    assert.equal(loadConfig({ cwd }).options.base, 24)
    assert.equal(loadConfig({ cwd: other }).options.base, 20)
    assert.equal(loadConfig({ config: false, cwd }), undefined)
    fs.unlinkSync(config)
    assert.equal(loadConfig({ cwd }).options.base, 16)
    assert.throws(() => loadConfig({ config }), /px-to-units\.config\.json/)
})

test('最多保留 64 份配置，优先淘汰最久未访问的文件', t => {
    const root = workspace(t)
    const files = Array.from({ length: 65 }, (_, i) => path.join(root, i + '.json'))
    for (const file of files) fs.writeFileSync(file, '{}')
    const reads = trackStableReads(t, root)
    for (const config of files.slice(0, 64)) loadConfig({ config })
    loadConfig({ config: files[0] })
    loadConfig({ config: files[64] })
    loadConfig({ config: files[0] })
    loadConfig({ config: files[1] })
    assert.deepEqual(reads, [...files, files[1]])
})
