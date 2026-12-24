const { createFilter, isCSSRequest } = require('vite')
const { parseAndConvert, resolveOptions } = require('./src/converter')

// 跳过 Vite 返回资源地址、原文或代理模块的请求。
const assetRequest = /[?&](?:raw|url|worker|sharedworker|commonjs-proxy)\b/

function pxToUnits(options = {}) {
    const settings = resolveOptions(options)
    const { include, exclude } = options
    let filter = createFilter(include, exclude)

    return {
        name: 'px-to-units',
        configResolved(config) {
            filter = createFilter(include, exclude, { resolve: config.root })
        },
        // 使用默认顺序，在 Vite 完成预处理后、注入或提取 CSS 前转换。
        transform(code, id) {
            if (!isCSSRequest(id) || assetRequest.test(id)) return null
            const file = id.split(/[?#]/, 1)[0].replaceAll('\\', '/')
            if (/(^|\/)node_modules\//.test(file) || !filter(file)) return null
            // CSS 转义也能拼出 px，例如 32p\78。
            if (!/px|\\/i.test(code)) return null

            // 默认每个模块只提示一次。指定 onWarning 时由调用方处理每个位置。
            let firstWarning
            let skipped = 0
            const onWarning = settings.onWarning ?? (warning => {
                firstWarning ??= warning
                skipped++
            })
            const { root, count } = parseAndConvert(code, { ...settings, onWarning }, file)
            if (firstWarning) {
                const { message, line, column } = firstWarning
                const rest = skipped > 1 ? ` 另有 ${skipped - 1} 处保留原值。` : ''
                this?.warn?.(message + rest, { line, column: column - 1 })
            }
            if (!count) return null

            const result = root.toResult({
                from: file,
                to: file,
                map: { inline: false, annotation: false }
            })
            return { code: result.css, map: result.map.toJSON() }
        }
    }
}

module.exports = pxToUnits
