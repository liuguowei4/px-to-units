const converter = require('./src/converter')
const { loadConfig, resolveProject } = require('./src/config')
const { convertFile, convertDirectory, previewFiles } = require('./src/files')

function convert(css, options) {
    return converter.convert(css, resolveProject(options).options)
}

function preview(css, options) {
    return converter.preview(css, resolveProject(options).options)
}

if (require.main === module) {
    // 保留 v1.1 的 npm run dev 和 node index.js 无参数用法。
    require('./bin/cli').run(require('./package.json').config)
}

module.exports = { convert, preview, previewFiles, convertFile, convertDirectory, loadConfig }
