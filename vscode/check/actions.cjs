const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { createRequire } = require('node:module')
const { runInNewContext } = require('node:vm')
const { contributes } = require('../package.json')

// 对话框只模拟用户选择。加载真实命令和默认设置，检查应用的编辑范围。
function actions(showQuickPick) {
    const settings = contributes.configuration.properties
    const commands = new Map()
    const edits = []
    const document = {
        version: 1, languageId: 'css', getText: () => 'a{width:24px; margin:48px}',
        positionAt: n => n, offsetAt: n => n
    }
    const editor = {
        document, selections: [{ start: 8, end: 12 }],
        edit(build) {
            build({ replace: ({ start, end }, value) => edits.push([start, end, value]) })
            return true
        }
    }
    const api = {
        Range: class { constructor(start, end) { Object.assign(this, { start, end }) } },
        commands: { registerCommand: (name, execute) => commands.set(name, execute) },
        languages: { registerHoverProvider() {} },
        workspace: { getConfiguration: () => ({ get: key => settings['pxToUnits.' + key].default }) },
        window: {
            activeTextEditor: editor, showQuickPick, setStatusBarMessage() {},
            showErrorMessage: message => assert.fail(message)
        }
    }
    const path = require.resolve('../extension')
    const local = createRequire(path)
    const module = { exports: {} }
    runInNewContext(readFileSync(path, 'utf8'), { module, require: id => id === 'vscode' ? api : local(id) })
    module.exports.activate({ subscriptions: [] })
    return { editor, edits, choose: commands.get('pxToUnits.convertAs'), convert: commands.get('pxToUnits.convert') }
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
