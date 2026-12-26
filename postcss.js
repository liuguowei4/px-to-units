const { convertRoot, resolveOptions } = require('./src/converter')

function pxToUnits(options = {}) {
    const settings = resolveOptions(options)
    return {
        postcssPlugin: 'px-to-units',
        // 等其他声明访问器完成后处理现有 AST，避免反复访问和重复提示。
        OnceExit(root, { result }) {
            function warn(decl, _token, warning, index) {
                const range = decl.source ? { index, endIndex: index + warning.value.length } : undefined
                decl.warn(result, warning.message, range)
            }
            convertRoot(root, settings, undefined, settings.onWarning ? undefined : warn)
        }
    }
}

pxToUnits.postcss = true
module.exports = pxToUnits
