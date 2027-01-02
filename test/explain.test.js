const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { explain, preview, previewFiles, convert, createConverter } = require('px-to-units')

const options = { config: false, mixed: 'enhanced', width: 375, height: 800, trimZeros: true }

test('逐个说明选择器、属性、注释和禁用规则，排除非声明、注释内容、字符串和 URL', () => {
    const css = [
        '@media(min-width:320px){.skip,.ok{width:12px;.child{height:16px}}}',
        '/* px-to-units-ignore-next */ /* 99px */ .a{padding:10px;.b{width:25px}}',
        '.c{ /* px-to-units-disable */ padding:16px; /* px-to-units-enable */',
        '/* px-to-units-ignore-next */ width:20px;',
        'height:24px;--gap:32px;left:48px;top:64px;border:8px solid;',
        'font-size:16px;gap:var(--gap, 75px);content:"100px";background:url(/24px.png)}'
    ].join('\r\n')
    const opts = { ...options, ignoreSelectors: '.skip', includeProperties: ['width', 'top', 'border', 'font-size', 'gap'],
        ignoreProperties: 'height', convertCustomProperties: false, rules: [{ property: 'top', unit: false }] }
    const { decisions, ...output } = explain(css, opts)
    assert.deepEqual(output, preview(css, opts))
    assert.equal(output.css, convert(css, opts))
    assert.equal(output.count, 2)
    assert.equal(output.warnings.length, 0)
    assert.deepEqual(decisions.map(d => d.reason), [
        'IGNORED_SELECTOR', 'IGNORED_SELECTOR', 'IGNORE_NEXT', 'IGNORE_NEXT', 'DISABLED', 'IGNORE_NEXT',
        'IGNORED_PROPERTY', 'CUSTOM_PROPERTY', 'NOT_INCLUDED', 'RULE_DISABLED', 'RULE_DISABLED', 'CONVERTED', 'CONVERTED'
    ])
    assert.deepEqual(decisions.slice(-4).map(d => d.rule), ['rules[0]', 'enhanced:border*', 'enhanced:font-size', undefined])
    assert.deepEqual(decisions.slice(-4).map(d => d.reference), [undefined, undefined, 16, 375])
    assert.deepEqual(decisions.slice(-4).map(d => d.after), ['64px', '8px', '1rem', '20vw'])
    for (const item of decisions) {
        assert.ok(css.split('\r\n')[item.line - 1].slice(item.column - 1).startsWith(item.before))
        if (item.reason !== 'CONVERTED') assert.equal(item.after, item.before)
    }
})

test('细线、阈值和舍入保护使用实际命中规则的参数，不重复触发警告', () => {
    const warnings = []
    const css = 'a{margin:0px -1px 2px 4px 5px;top:3px;height:4px;--a:var(--b,1px)}'
    const opts = { ...options, minPx: 3, maxPx: 4, rules: {
        top: { unit: 'vh', precision: 0 }, height: { unit: '%', strictPercent: true },
        '--a': { unit: 'rem', base: 20, minPx: 0, keepSmall: false }
    }, onWarning: w => warnings.push(w) }
    const report = explain(css, opts)
    assert.deepEqual(report.decisions.map(d => d.reason), [
        'ZERO', 'KEEP_SMALL', 'BELOW_MIN', 'CONVERTED', 'ABOVE_MAX', 'ROUNDED_TO_ZERO',
        'UNSUPPORTED_PERCENTAGE', 'CONVERTED'
    ])
    assert.deepEqual(warnings, report.warnings)
    assert.equal(warnings.length, 2)
    assert.equal(report.decisions.at(-1).reference, 20)
    assert.equal(report.decisions.at(-1).after, '0.05rem')
    assert.deepEqual(explain('a{color:red}', opts).decisions, [])
    assert.throws(() => explain('a{', opts), /Unclosed/)
})

test('转义、前缀和内联注释的诊断保留原文和原始列号', () => {
    const css = 'a{_width:75p\\78; padding: 1px /* 2px */ 0px 30px;}'
    const report = explain(css, options)
    assert.deepEqual(report.decisions.map(d => d.before), ['75p\\78', '1px', '0px', '30px'])
    assert.deepEqual(report.decisions.map(d => d.column), report.decisions.map(d => css.indexOf(d.before, d.column - 1) + 1))
    assert.equal(report.decisions[0].after, '20vw')
})

test('文件预览按需附带独立诊断，不写文件。实例与自动加载 API 使用各自的配置生命周期', async t => {
    const tmp = path.resolve(os.tmpdir())
    const dir = await fs.mkdtemp(path.join(tmp, 'px-decisions-'))
    t.after(async () => {
        assert.equal(path.dirname(dir), tmp)
        assert.ok(path.basename(dir).startsWith('px-decisions-'))
        await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 })
    })
    const config = path.join(dir, 'px-to-units.config.json')
    const css = '.a{line-height:24px}'
    await fs.writeFile(config, '{"mixed":"enhanced","base":16,"trimZeros":true}')
    await fs.writeFile(path.join(dir, 'a.css'), css)
    await fs.writeFile(path.join(dir, 'b.css'), '.b{padding:1px}')
    const snapshot = createConverter({ config })
    const entries = []
    const opts = { path: dir, output: path.join(dir, 'out') }
    for await (const item of previewFiles({ ...opts, explain: true })) entries.push(item)
    assert.deepEqual(entries.map(d => d.decisions[0].reason), ['CONVERTED', 'KEEP_SMALL'])
    assert.equal(entries[0].decisions.length, 1)
    assert.equal(entries[0].css, '.a{line-height:1.5rem}')
    for await (const item of previewFiles(opts)) assert.equal(Object.hasOwn(item, 'decisions'), false)
    await assert.rejects(previewFiles({ ...opts, explain: 1 }).next(), /explain/)
    await assert.rejects(fs.stat(opts.output), { code: 'ENOENT' })
    await fs.writeFile(config, '{"mixed":"enhanced","base":12,"trimZeros":true}')
    assert.equal(explain(css, { config }).css, '.a{line-height:2rem}')
    assert.equal(snapshot.explain(css).css, '.a{line-height:1.5rem}')
    await fs.unlink(config)
    assert.equal(snapshot.convert(css), '.a{line-height:1.5rem}')
    assert.throws(() => createConverter({ config }), /ENOENT/)
})
