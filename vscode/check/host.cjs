const assert = require('node:assert/strict')
const { writeFile } = require('node:fs/promises')
const vscode = require('vscode')
const { publisher, name } = require('../package.json')

async function checkEditor() {
    const extension = vscode.extensions.getExtension(`${publisher}.${name}`)
    assert.ok(extension, '找不到 PX to Units 扩展')
    await extension.activate()
    const source = '.icon-24px { width: 192px; margin: -96px 48px 24px; border: 1px solid; content: "32px" }'
    const doc = await vscode.workspace.openTextDocument({ language: 'css', content: source })
    const editor = await vscode.window.showTextDocument(doc)
    const execute = (id, ...args) => vscode.commands.executeCommand(id, ...args)
    try {
        const start = source.indexOf('192px')
        const hovers = await execute('vscode.executeHoverProvider', doc.uri, doc.positionAt(start + 2))
        const preview = hovers.flatMap(hover => hover.contents).map(item => item.value ?? item).join('\n')
        assert.match(preview, /10\.0000vw/)
        assert.equal(doc.getText(), source)

        editor.selection = new vscode.Selection(doc.positionAt(start), doc.positionAt(start + 5))
        await execute('pxToUnits.convert')
        const selected = source.replace('192px', '10.0000vw')
        assert.equal(doc.getText(), selected)

        const cursor = doc.positionAt(selected.indexOf('-96px') + 2)
        editor.selection = new vscode.Selection(cursor, cursor)
        await execute('pxToUnits.convert')
        const beforeAll = selected.replace('-96px', '-5.0000vw')
        assert.equal(doc.getText(), beforeAll)

        await execute('pxToUnits.convertDocument')
        assert.equal(doc.getText(), beforeAll.replace('48px 24px', '2.5000vw 1.2500vw'))
        await execute('undo')
        assert.equal(doc.getText(), beforeAll, '全文件转换应当可以一次撤销')

        editor.selections = ['48px', '24px;'].map(raw => {
            const position = doc.positionAt(beforeAll.indexOf(raw) + 1)
            return new vscode.Selection(position, position)
        })
        await execute('pxToUnits.convert')
        assert.equal(doc.getText(), beforeAll.replace('48px 24px', '2.5000vw 1.2500vw'))
        await execute('undo')
        assert.equal(doc.getText(), beforeAll, '多光标编辑应当可以一次撤销')
    } finally {
        if (doc.isUntitled && vscode.window.activeTextEditor?.document === doc) {
            await execute('workbench.action.revertAndCloseActiveEditor')
        }
    }
}

async function checkLanguages() {
    for (const language of ['scss', 'less', 'html']) {
        const content = language === 'html'
            ? '<script>const a="48px"</script><style>.x{width:192px}</style>'
            : '.x { // 96px\n &:hover { margin: 192px; } }'
        const doc = await vscode.workspace.openTextDocument({ language, content })
        const editor = await vscode.window.showTextDocument(doc)
        try {
            await vscode.commands.executeCommand('pxToUnits.convertDocument')
            assert.equal(doc.getText(), content.replace('192px', '10.0000vw'), language)
        } finally {
            if (doc.isUntitled && vscode.window.activeTextEditor === editor) {
                await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor')
            }
        }
    }
}

exports.run = async () => {
    const result = process.env.PX_TEST_RESULT
    try {
        await checkEditor()
        await checkLanguages()
        if (result) await writeFile(result, 'PASS\n')
    } catch (error) {
        if (result) await writeFile(result, error.stack || String(error))
        throw error
    }
}
