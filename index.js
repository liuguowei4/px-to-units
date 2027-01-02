const converter = require('./src/converter')
const { loadConfig, resolveProject } = require('./src/config')
const { convertFile, convertDirectory, previewFiles } = require('./src/files')

function convert(css, options) {
    return converter.convert(css, resolveProject(options).options)
}

function preview(css, options) {
    return converter.preview(css, resolveProject(options).options)
}

function explain(css, options) {
    const settings = converter.resolveOptions(resolveProject(options).options)
    return converter.previewResolved(css, settings, true)
}

// 每个实例只读取配置并编译规则一次。警告、改动和诊断数组始终属于单次调用。
function createConverter(options) {
    const settings = converter.resolveOptions(resolveProject(options).options)
    return {
        convert: css => converter.convertCss(css, settings),
        preview: css => converter.previewResolved(css, settings),
        explain: css => converter.previewResolved(css, settings, true)
    }
}

if (require.main === module) {
    // 保留 v1.1 的 npm run dev 和 node index.js 无参数用法。
    require('./bin/cli').run(require('./package.json').config)
}

module.exports = { convert, preview, explain, createConverter, previewFiles, convertFile, convertDirectory, loadConfig }
