import { EditorState } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, placeholder } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { HighlightStyle, syntaxHighlighting, bracketMatching } from '@codemirror/language'
import { css } from '@codemirror/lang-css'
import { tags } from '@lezer/highlight'

const colors = HighlightStyle.define([
    { tag: [tags.className, tags.tagName, tags.labelName, tags.keyword], color: 'var(--selector)' },
    { tag: [tags.propertyName, tags.variableName], color: 'var(--property)' },
    { tag: [tags.number, tags.unit], color: 'var(--value)' },
    { tag: [tags.color, tags.string, tags.atom], color: 'var(--literal)' },
    { tag: tags.comment, color: 'var(--muted)' }
])

export function editor(parent, doc, onChange) {
    const readOnly = !onChange
    return new EditorView({
        parent, doc,
        extensions: [
            css(), lineNumbers(), syntaxHighlighting(colors), EditorView.lineWrapping,
            EditorState.tabSize.of(2),
            placeholder(readOnly ? '转换结果将显示在这里' : '粘贴 CSS 代码、输入 16px 或拖入 CSS 文件…'),
            EditorView.contentAttributes.of({
                'aria-label': readOnly ? '转换结果' : '输入 CSS',
                'aria-readonly': String(readOnly),
                tabindex: '0',
                spellcheck: 'false'
            }),
            readOnly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : [
                bracketMatching(), history(), keymap.of([...defaultKeymap, ...historyKeymap]),
                EditorView.updateListener.of(onChange)
            ]
        ]
    })
}

export function replaceText(view, text) {
    view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        selection: { anchor: 0 }
    })
}

export function connectScrolling(input, output, sync) {
    function align(first, second) {
        if (!sync.checked) return
        const a = first.scrollDOM
        const b = second.scrollDOM
        const extent = a.scrollHeight - a.clientHeight
        const top = extent > 0 ? a.scrollTop / extent * (b.scrollHeight - b.clientHeight) : 0
        if (Math.abs(b.scrollTop - top) > 1) b.scrollTop = top
    }
    const fromInput = () => align(input, output)
    input.scrollDOM.addEventListener('scroll', fromInput)
    output.scrollDOM.addEventListener('scroll', () => align(output, input))
    sync.addEventListener('change', fromInput)
    return fromInput
}
