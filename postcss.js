const path = require('node:path')
const { convertRoot, resolveOptions } = require('./src/converter')
const { resolveProject } = require('./src/config')

function pxToUnits(options = {}) {
    resolveOptions(options)
    return {
        postcssPlugin: 'px-to-units',
        // 等其他声明访问器完成后处理现有 AST，避免反复访问和重复提示。
        OnceExit(root, { result }) {
            // 同一个处理器可能处理多个子项目，每份样式分别查找最近的配置。
            const from = result.opts.from || root.source?.input?.file
            const file = from && path.resolve(from)
            const directory = file && options.config === undefined ? path.dirname(file) : process.cwd()
            const project = resolveProject(options, directory)
            if (project.filename) {
                result.messages.push({ type: 'dependency', plugin: 'px-to-units', file: project.filename, parent: file })
            }
            if (file && project.excluded(file)) return
            const settings = resolveOptions(project.options)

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
