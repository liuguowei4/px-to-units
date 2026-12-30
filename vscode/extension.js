const vscode = require('vscode')
const { dirname } = require('node:path')
const { resolveProject } = require('../src/config')
const { resolveOptions } = require('../src/converter')
const { analyzeDocument } = require('./document')
const { analyze, selectEdits } = require('./core')

const languages = ['css', 'scss', 'less', 'html', 'vue']
const cache = new WeakMap()

function getOptions(document) {
    const config = vscode.workspace.getConfiguration('pxToUnits', document.uri)
    const keys = [
        'unit', 'mixed', 'width', 'height', 'base', 'precision', 'keepSmall', 'trimZeros',
        'strictPercent', 'percentBase', 'minPx', 'maxPx', 'includeProperties',
        'ignoreProperties', 'ignoreSelectors', 'convertCustomProperties'
    ]
    const options = Object.fromEntries(keys.map(key => [key, config.get(key) ?? undefined]))
    options.hover = config.get('hover')
    if (document.uri?.scheme !== 'file' || !config.get('useProjectConfig')) return options
    const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri
    if (folder?.scheme !== 'file') return options

    const file = document.uri.fsPath
    const project = resolveProject({}, dirname(file), folder.fsPath)
    if (project.excluded(file)) return null
    // 只检查项目中也有的选项，避免将清单的默认值误当作用户对项目的覆盖。
    for (const [key, value] of Object.entries(project.options)) {
        const info = Object.hasOwn(options, key) ? config.inspect(key) : undefined
        if (info && [info.globalValue, info.workspaceValue, info.workspaceFolderValue].some(item => item !== undefined)) continue
        options[key] = value
    }
    return options
}

function inspect(document, options) {
    const key = JSON.stringify([document.version, document.languageId, options])
    const previous = cache.get(document)
    if (previous?.key === key) return previous.items
    const items = analyzeDocument(document.getText(), document.languageId, { ...options, includeSkipped: true })
    cache.set(document, { key, items })
    return items
}

function rangeFor(document, item) {
    return new vscode.Range(document.positionAt(item.start), document.positionAt(item.end))
}

function unitChoice(document, first, options, unit) {
    let item = first
    let detail
    if (unit !== options.unit) {
        // 百分比需要原属性和函数上下文。其余单位只试算首个值，避免反复解析整篇文档。
        if (unit === '%') {
            item = inspect(document, { ...options, unit }).find(candidate => candidate.start === first.start)
        } else {
            // 选中项已经通过原属性筛选，临时试算用的 width 不再参与筛选。
            item = analyze('width:' + first.raw, {
                ...options, unit, includeSkipped: true, includeProperties: undefined, ignoreProperties: undefined
            })[0]
            if (item?.warning) detail = '按当前精度会舍入为零。请提高小数精度。'
        }
    }
    if (!item) return { label: unit, description: '首个尺寸无法预览' }
    if (item.warning) return { label: unit, description: '保留 ' + first.raw, detail: detail ?? item.warning.message }
    return { label: unit, description: first.raw + ' → ' + item.value }
}

function provideHover(document, position, token) {
    if (token.isCancellationRequested || !/px|\\/i.test(document.lineAt(position).text)) return
    try {
        const options = getOptions(document)
        if (!options?.hover) return
        const offset = document.offsetAt(position)
        const item = inspect(document, options).find(it => it.start <= offset && offset < it.end)
        if (!item) return
        const { unit, reference } = item.unit ? item : resolveOptions(options)
        const text = new vscode.MarkdownString('**PX to Units**\n\n')
        text.appendText(item.warning ? item.warning.message : item.raw + ' → ' + item.value)
        text.appendMarkdown('\n\n')
        text.appendText((unit === 'rem' ? '根字号 ' : '换算基准 ') + reference + 'px')
        if (item.rule) text.appendText(' · 命中规则 ' + item.rule)
        return new vscode.Hover(text, rangeFor(document, item))
    } catch {
        // 编辑中的样式可能暂时不完整，只有用户主动转换时才提示错误。
        return undefined
    }
}

function selectionOffsets(editor) {
    return editor.selections.map(({ start, end }) => ({
        start: editor.document.offsetAt(start), end: editor.document.offsetAt(end)
    }))
}

async function convertEditor(mode) {
    const editor = vscode.window.activeTextEditor
    if (!editor || !languages.includes(editor.document.languageId)) return
    const { document } = editor
    const version = document.version
    const ranges = selectionOffsets(editor)
    try {
        const settings = getOptions(document)
        if (!settings) {
            vscode.window.setStatusBarMessage('PX to Units · 项目配置已排除当前文件。', 4000)
            return
        }
        // 手动选单位只影响本次操作，预览与应用均使用相同的单单位配置。
        const options = mode === 'choose' ? { ...settings, mixed: false, rules: undefined } : settings
        const all = inspect(document, options)
        let candidates = mode === 'document' ? all : selectEdits(all, ranges)
        if (!candidates.length) {
            const hint = mode === 'document' ? '文档中没有可转换的 px。' : '请选中完整的 px 尺寸或把光标放在尺寸上。'
            vscode.window.setStatusBarMessage('PX to Units · ' + hint + (options.keepSmall ? '当前保留 ≤ 1px 的细线。' : ''), 4000)
            return
        }
        if (mode === 'choose') {
            const units = new Set([options.unit, 'vw', 'vh', 'rem', 'vmin', 'vmax', '%'])
            const choices = Array.from(units, unit => unitChoice(document, candidates[0], options, unit))
            const choice = await vscode.window.showQuickPick(choices, {
                title: 'PX to Units · 选中 ' + candidates.length + ' 处尺寸',
                placeHolder: '预览首个尺寸，选择本次使用的单位'
            })
            if (!choice) return
            if (editor !== vscode.window.activeTextEditor || document.version !== version ||
                JSON.stringify(selectionOffsets(editor)) !== JSON.stringify(ranges) ||
                JSON.stringify(getOptions(document)) !== JSON.stringify(settings)) {
                vscode.window.setStatusBarMessage('PX to Units · 文档、选区或配置已改变，请重新转换。', 4000)
                return
            }
            if (choice.label !== options.unit) {
                options.unit = choice.label
                candidates = selectEdits(inspect(document, options), ranges)
            }
        }
        const edits = candidates.filter(item => !item.warning)
        const skipped = candidates.length - edits.length
        const notice = skipped ? '保留 ' + skipped + ' 处 · ' + candidates.find(item => item.warning).warning.message : ''
        if (!edits.length) {
            vscode.window.setStatusBarMessage('PX to Units · ' + (notice || '没有可转换的 px。'), 5000)
            return
        }
        // 文档中只替换实际命中的尺寸，所有选区组成一次可撤销的编辑。
        const ok = await editor.edit(builder => {
            for (const item of edits) builder.replace(rangeFor(document, item), item.value)
        }, { undoStopBefore: true, undoStopAfter: true })
        if (!ok) throw new Error('编辑器未应用更改，请检查文档是否只读或已发生变化。')
        const units = [...new Set(edits.map(item => item.unit ?? options.unit))]
        const summary = 'PX to Units · 已将 ' + edits.length + ' 处尺寸转换为 ' + units.join('、')
        vscode.window.setStatusBarMessage(skipped ? summary + ' · ' + notice : summary, skipped ? 5000 : 3000)
    } catch (error) {
        const location = error.line ? '第 ' + error.line + ' 行 · ' : ''
        vscode.window.showErrorMessage('PX to Units · ' + location + (error.reason || error.message))
    }
}

function activate(context) {
    context.subscriptions.push(
        vscode.commands.registerCommand('pxToUnits.convert', () => convertEditor('selection')),
        vscode.commands.registerCommand('pxToUnits.convertAs', () => convertEditor('choose')),
        vscode.commands.registerCommand('pxToUnits.convertDocument', () => convertEditor('document')),
        vscode.languages.registerHoverProvider(languages.map(language => ({ language, scheme: '*' })), { provideHover })
    )
}

module.exports = { activate }
