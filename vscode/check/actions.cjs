const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { createRequire } = require('node:module')
const { runInNewContext } = require('node:vm')
const { contributes } = require('../package.json')

// 对话框只模拟用户选择。加载真实命令和默认设置，检查应用的编辑范围。
function actions(showQuickPick, source = 'a{width:24px; margin:48px}', options = {}) {
    const settings = contributes.configuration.properties
    const commands = new Map()
    const edits = []
    const messages = []
    let hover
    const document = {
        version: 1, languageId: 'css', getText: () => source, lineAt: () => ({ text: source }),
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
        workspace: { getConfiguration: () => ({ get: key => options[key] ?? settings['pxToUnits.' + key].default }) },
        window: {
            activeTextEditor: editor, showQuickPick, setStatusBarMessage(message) { messages.push(message) },
            showErrorMessage: message => assert.fail(message)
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
