const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { basename, dirname, join, resolve } = require('node:path')
const { createRequire } = require('node:module')
const { runInNewContext } = require('node:vm')
const { contributes } = require('../package.json')

// 对话框只模拟用户选择。加载真实命令和默认设置，检查应用的编辑范围。
function actions(showQuickPick, source = 'a{width:24px; margin:48px}', options = {}, project = {}) {
    const settings = contributes.configuration.properties
    const commands = new Map()
    const edits = []
    const messages = []
    let hover
    const document = {
        version: 1, languageId: 'css', uri: project.uri, getText: () => source, lineAt: () => ({ text: source }),
        positionAt: n => n, offsetAt: n => n
    }
    const editor = {
        document, selections: [{ start: 8, end: 12 }],
        edit(build) {
            const before = edits.length
            build({ replace: ({ start, end }, value) => edits.push([start, end, value]) })
            assert.ok(edits.length > before, '不应提交空编辑')
            return true
        }
    }
    const api = {
        Range: class { constructor(start, end) { Object.assign(this, { start, end }) } },
        MarkdownString: class {
            constructor(value) { this.value = value }
            appendText(text) { this.value += text }
            appendMarkdown(text) { this.value += text }
        },
        Hover: class { constructor(text) { this.value = text.value } },
        commands: { registerCommand: (name, execute) => commands.set(name, execute) },
        languages: { registerHoverProvider(_, provider) { hover = provider.provideHover } },
        workspace: {
            getWorkspaceFolder: () => project.folder,
            getConfiguration: () => ({
                get: key => options[key] ?? settings['pxToUnits.' + key].default,
                inspect: key => ({ workspaceFolderValue: options[key], defaultValue: settings['pxToUnits.' + key].default })
            })
        },
        window: {
            activeTextEditor: editor, showQuickPick, setStatusBarMessage(message) { messages.push(message) },
            showErrorMessage: project.onError ?? (message => assert.fail(message))
        }
    }
    const path = require.resolve('../extension')
    const local = createRequire(path)
    const module = { exports: {} }
    runInNewContext(readFileSync(path, 'utf8'), { module, require: id => id === 'vscode' ? api : local(id) })
    module.exports.activate({ subscriptions: [] })
    return {
        editor, edits, messages, hover: offset => hover(document, offset, {})?.value,
        choose: commands.get('pxToUnits.convertAs'), convert: commands.get('pxToUnits.convert'),
        convertDocument: commands.get('pxToUnits.convertDocument')
    }
}

function workspace(t) {
    const parent = resolve(tmpdir())
    const root = mkdtempSync(join(parent, 'px-editor-'))
    t.after(() => {
        assert.equal(dirname(root), parent)
        assert.ok(basename(root).startsWith('px-editor-'))
        rmSync(root, { recursive: true, force: true, maxRetries: 3 })
    })
    const folder = join(root, 'project')
    const dir = join(folder, 'src')
    mkdirSync(dir, { recursive: true })
    return {
        uri: { scheme: 'file', fsPath: join(dir, 'card.css') },
        folder: { uri: { scheme: 'file', fsPath: folder } },
        save(data, where = folder) {
            writeFileSync(join(where, 'px-to-units.config.json'), JSON.stringify(data))
        }
    }
}

test('临时选择 rem 能看到预览，下一次快捷转换仍使用默认单位', async () => {
    const commands = actions(choices => {
        const rem = choices.find(item => item.label === 'rem')
        assert.equal(rem.description, '24px → 1.5000rem')
        return rem
    })
    await commands.choose()
    await commands.convert()
    assert.deepEqual(commands.edits, [[8, 12, '1.5000rem'], [8, 12, '1.2500vw']])
})

test('取消选择、切换选区或写入新内容后，不应用过期的转换', async () => {
    for (const mode of ['cancel', 'selection', 'version']) {
        const actionsUnderTest = actions(choices => {
            if (mode === 'cancel') return undefined
            if (mode === 'selection') actionsUnderTest.editor.selections = [{ start: 21, end: 25 }]
            if (mode === 'version') actionsUnderTest.editor.document.version++
            return choices[0]
        })
        await actionsUnderTest.choose()
        assert.deepEqual(actionsUnderTest.edits, [], mode)
    }
})

test('百分比预览尊重原属性，只有边框时不写入，整篇转换仍处理宽度', async () => {
    const source = 'a{border:24px solid; width:48px}'
    const commands = actions(choices => {
        const percent = choices.find(item => item.label === '%')
        assert.equal(percent.description, '保留 24px')
        assert.ok(percent.detail)
        return percent
    }, source)
    commands.editor.selections = [{ start: 9, end: 13 }]
    await commands.choose()
    assert.deepEqual(commands.edits, [])
    assert.match(commands.messages.at(-1), /保留 1 处/)

    const byPercent = actions(undefined, source, { unit: '%' })
    await byPercent.convertDocument()
    const offset = source.indexOf('48px')
    assert.deepEqual(byPercent.edits, [[offset, offset + 4, '2.5000%']])
    assert.match(byPercent.messages.at(-1), /转换为 %.*保留 1 处/)
})

test('默认单位触发保护时悬浮、状态栏和菜单给出相同原因，仍可临时改用 rem', async () => {
    for (const [source, options, value] of [
        ['a{border:24px solid}', { unit: '%' }, '1.5000rem'],
        ['a{width:8px}', { precision: 0 }, '1rem']
    ]) {
        const start = source.indexOf(':') + 1
        const end = source.indexOf('px') + 2
        let reason
        const commands = actions(choices => {
            assert.match(choices[0].description, /保留/)
            reason = choices[0].detail
            return choices.find(item => item.label === 'rem')
        }, source, options)
        commands.editor.selections = [{ start, end }]
        await commands.convert()
        assert.deepEqual(commands.edits, [])
        await commands.choose()
        assert.ok(reason)
        assert.ok(commands.hover(start).includes(reason))
        assert.ok(commands.messages[0].includes(reason))
        assert.deepEqual(commands.edits, [[start, end, value]])
    }
})

test('临时改用低精度 vw，预览不会误报属性，只应用非零结果', async () => {
    const source = 'a{padding:8px 96px}'
    const commands = actions(choices => {
        const vw = choices.find(item => item.label === 'vw')
        assert.equal(vw.description, '保留 8px')
        assert.match(vw.detail, /舍入为零/)
        assert.doesNotMatch(vw.detail, /width/)
        return vw
    }, source, { unit: 'rem', precision: 0 })
    commands.editor.selections = [{ start: 0, end: source.length }]
    await commands.choose()
    const start = source.indexOf('96px')
    assert.deepEqual(commands.edits, [[start, start + 4, '5vw']])
    assert.match(commands.messages.at(-1), /转换为 vw.*保留 1 处.*padding/)
})

test('整篇转换、悬停和严格百分比共享筛选、参考宽度及去尾零选项', async () => {
    const source = '.logo{width:8px}a{width:48px;height:16px;/* px-to-units-ignore-next */left:12px;right:4px}'
    const commands = actions(undefined, source, {
        unit: '%', percentBase: 240, strictPercent: true, trimZeros: true, minPx: 6, ignoreSelectors: ['.logo']
    })
    assert.equal(commands.hover(source.indexOf('8px')), undefined)
    assert.match(commands.hover(source.indexOf('16px')), /严格模式/)
    const start = source.indexOf('48px')
    assert.match(commands.hover(start), /48px → 20%/)
    await commands.convertDocument()
    assert.deepEqual(commands.edits, [[start, start + 4, '20%']])
    assert.match(commands.messages.at(-1), /保留 1 处/)
})

test('按属性筛选后临时选择 rem 可预览已选中的其他属性', async () => {
    const source = 'a{padding:24px;width:48px}'
    const commands = actions(choices => {
        const rem = choices.find(item => item.label === 'rem')
        assert.equal(rem.description, '24px → 1.5rem')
        return rem
    }, source, { includeProperties: ['padding*'], ignoreProperties: ['width'], trimZeros: true })
    commands.editor.selections = [{ start: 0, end: source.length }]
    await commands.choose()
    assert.deepEqual(commands.edits, [[10, 14, '1.5rem']])
})

test('项目规则与内置预设共享实际单位和基准，手动设置优先于项目，默认设置不覆盖项目', async t => {
    const project = workspace(t)
    project.save({
        width: 375, height: 800, mixed: true, precision: 2, trimZeros: true,
        rules: { 'font-size': { unit: 'rem', base: 20 }, 'border*': false }
    })
    const source = '.a{width:75px;height:80px;font-size:24px;border:8px solid}'
    const commands = actions(undefined, source, { height: 400 }, project)
    const preview = commands.hover(source.indexOf('24px'))
    assert.match(preview, /24px → 1\.2rem/)
    assert.match(preview, /根字号 20px.*font-size/)
    assert.equal(commands.hover(source.indexOf('8px')), undefined)
    await commands.convertDocument()
    assert.deepEqual(commands.edits.map(edit => edit[2]), ['20vw', '20vh', '1.2rem'])
    assert.match(commands.messages.at(-1), /vw、vh、rem/)
})

test('显式设为默认值可覆盖项目选项，关闭预设后仍应用自定义规则', async t => {
    const project = workspace(t)
    project.save({ mixed: true, width: 375, trimZeros: true, rules: { padding: 'rem' } })
    const source = 'a{width:192px;height:96px;padding:24px}'
    const commands = actions(undefined, source, { mixed: false, width: 1920 }, project)
    await commands.convertDocument()
    assert.deepEqual(commands.edits.map(edit => edit[2]), ['10vw', '5vw', '1.5rem'])
})

test('增强混合在同一条声明中分别预览并转换 X 和 Y，悬停显示实际基准与命中规则', async t => {
    const project = workspace(t)
    project.save({ mixed: 'enhanced', width: 400, height: 800, base: 20, trimZeros: true })
    const source = 'a{transform:translate3d(8px,16px,4px);line-height:30px;filter:drop-shadow(0 6px 12px)}'
    const commands = actions(choices => choices.find(item => item.label === 'rem'), source, {}, project)
    const x = source.indexOf('8px')
    const y = source.indexOf('16px')
    assert.match(commands.hover(x), /8px → 2vw[\s\S]*换算基准 400px.*enhanced:translateX/)
    assert.match(commands.hover(y), /16px → 2vh[\s\S]*换算基准 800px.*enhanced:translateY/)
    assert.match(commands.hover(source.indexOf('30px')), /根字号 20px.*enhanced:line-height/)
    assert.equal(commands.hover(source.indexOf('4px')), undefined)
    assert.equal(commands.hover(source.indexOf('6px 12px')), undefined)
    commands.editor.selections = [x, y].map(start => ({ start, end: start }))
    await commands.convert()
    assert.deepEqual(commands.edits, [[x, x + 3, '2vw'], [y, y + 4, '2vh']])
    assert.match(commands.messages.at(-1), /vw、vh/)
    await commands.choose()
    assert.deepEqual(commands.edits.slice(2), [[x, x + 3, '0.4rem'], [y, y + 4, '0.8rem']])
})

test('编辑器可选择增强混合，旧布尔值仍然可以覆盖项目预设', async t => {
    const project = workspace(t)
    const source = 'a{height:80px;block-size:80px;line-height:40px}'
    for (const [mixed, expected] of [
        ['enhanced', ['10vh', '10vh', '2rem']],
        [true, ['10vh', '20vw', '10vw']],
        [false, ['20vw', '20vw', '10vw']]
    ]) {
        project.save({ mixed: mixed === 'enhanced' ? false : 'enhanced', width: 400, height: 800, base: 20, trimZeros: true })
        const commands = actions(undefined, source, { mixed }, project)
        await commands.convertDocument()
        assert.deepEqual(commands.edits.map(edit => edit[2]), expected)
    }
})

test('项目规则中的百分比警告及多光标覆盖使用正确的位置', async t => {
    const project = workspace(t)
    const source = '.a{height:80px;left:30px;font-size:16px}'
    project.save({
        trimZeros: true, percentBase: 300, strictPercent: true,
        rules: [{ property: ['height', 'left'], selector: '.a', unit: '%' }, { property: '*', unit: 'rem' }]
    })
    const commands = actions(undefined, source, {}, project)
    const rejected = commands.hover(source.indexOf('80px'))
    assert.match(rejected, /严格模式/)
    assert.match(rejected, /换算基准 300px/)
    commands.editor.selections = ['80px', '30px', '16px'].map(raw => ({ start: source.indexOf(raw), end: source.indexOf(raw) }))
    await commands.convert()
    assert.deepEqual(commands.edits.map(edit => edit[2]), ['10%', '1rem'])
    assert.match(commands.messages.at(-1), /%、rem.*保留 1 处/)
})

test('临时选择单单位时跳过预设与规则表，随后恢复项目转换', async t => {
    const project = workspace(t)
    project.save({ width: 400, height: 800, mixed: true, trimZeros: true, rules: { height: 'rem' } })
    const source = 'a{height:32px;font-size:16px}'
    const commands = actions(items => {
        const vw = items.find(item => item.label === 'vw')
        assert.equal(vw.description, '32px → 8vw')
        return vw
    }, source, {}, project)
    commands.editor.selections = [{ start: 0, end: source.length }]
    await commands.choose()
    await commands.convert()
    assert.deepEqual(commands.edits.map(edit => edit[2]), ['8vw', '4vw', '2rem', '1rem'])
})

test('就近读取配置并限制到当前工作区，变更配置能刷新悬停和拦截过期操作', async t => {
    const project = workspace(t)
    project.save({ unit: 'rem' }, dirname(project.folder.uri.fsPath))
    const commands = actions(items => {
        project.save({ exclude: ['**/card.css'] })
        return items[0]
    }, 'a{width:24px}', {}, project)
    assert.match(commands.hover(8), /1\.2500vw/)
    project.save({ unit: 'rem' })
    assert.match(commands.hover(8), /1\.5000rem/)
    await commands.choose()
    assert.deepEqual(commands.edits, [])
    assert.match(commands.messages.at(-1), /配置已改变/)
    assert.equal(commands.hover(8), undefined)
    await commands.convertDocument()
    assert.deepEqual(commands.edits, [])
    assert.match(commands.messages.at(-1), /已排除/)
    project.save({ width: 240 }, dirname(project.uri.fsPath))
    assert.match(commands.hover(8), /10\.0000vw/)
})

test('无效项目配置不产生编辑，未加入工作区、远程文档和显式关闭项目读取时不访问本地配置', async t => {
    const project = workspace(t)
    project.save({ unit: 'invalid' })
    const errors = []
    const source = 'a{width:24px}'
    const commands = actions(undefined, source, {}, { ...project, onError: message => errors.push(message) })
    assert.equal(commands.hover(8), undefined)
    await commands.convert()
    assert.match(errors[0], /px-to-units\.config\.json/)
    assert.deepEqual(commands.edits, [])
    for (const editor of [
        actions(undefined, source, { useProjectConfig: false }, project),
        actions(undefined, source, {}, { uri: project.uri }),
        actions(undefined, source, {}, { ...project, uri: { ...project.uri, scheme: 'vscode-remote' } })
    ]) assert.match(editor.hover(8), /1\.2500vw/)
})
