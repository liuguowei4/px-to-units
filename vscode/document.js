const { Parser } = require('htmlparser2')
const scss = require('postcss-scss')
const less = require('postcss-less')
const { analyze } = require('./core')

const parsers = new Map([['css', undefined], ['scss', scss.parse], ['less', less.parse]])

function analyzeDocument(text, language, options) {
    if (parsers.has(language)) return analyze(text, options, parsers.get(language))
    if (language !== 'html' && language !== 'vue') return []

    // 按原文位置提取内联样式，避免把脚本字符串或注释中的 <style> 当成样式。
    const items = []
    let block
    const parser = new Parser({
        onopentag(name, attrs) {
            if (name !== 'style' || 'src' in attrs) return
            const lang = (attrs.lang || 'css').toLowerCase()
            if (!parsers.has(lang) || (attrs.type && attrs.type.toLowerCase() !== 'text/css')) return
            block = { start: parser.endIndex + 1, lang }
        },
        onclosetag(name, implied) {
            if (name !== 'style' || !block) return
            const { start, lang } = block
            block = undefined
            if (implied) return
            const css = text.slice(start, parser.startIndex)
            try {
                for (const item of analyze(css, options, parsers.get(lang))) {
                    items.push({ ...item, start: item.start + start, end: item.end + start })
                }
            } catch (error) {
                if (error.line) error.line += text.slice(0, start).split('\n').length - 1
                throw error
            }
        }
    }, { recognizeSelfClosing: true })
    parser.end(text)
    return items
}

module.exports = { analyzeDocument }
