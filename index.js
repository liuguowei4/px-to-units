const { convert, preview } = require('./src/converter')
const { convertFile, convertDirectory, previewFiles } = require('./src/files')

if (require.main === module) {
    // 保留 v1.1 的 npm run dev 和 node index.js 无参数用法。
    require('./bin/cli').run(require('./package.json').config)
}

module.exports = { convert, preview, previewFiles, convertFile, convertDirectory }
