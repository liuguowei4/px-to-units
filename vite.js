const path = require('node:path')
const { createFilter, isCSSRequest, normalizePath } = require('vite')
const { parseAndConvert, resolveOptions } = require('./src/converter')
const { CONFIG_NAME, resolveProject } = require('./src/config')

// 跳过 Vite 返回资源地址、原文或代理模块的请求。
const assetRequest = /[?&](?:raw|url|worker|sharedworker|commonjs-proxy)\b/

function pxToUnits(options = {}) {
    const { include, exclude, ...overrides } = options
    // 构造时先检查显式选项，Vite 确定 root 后再定位项目文件。
    resolveOptions(overrides)
    let filter = createFilter(include, exclude)
    let directory = process.cwd()
    let isDev = false
    let project

    function loadProject() {
        const { options, filename, excluded } = resolveProject(overrides, directory)
        const dependencies = new Set()
        if (filename) dependencies.add(normalizePath(filename))
        // 开发时还要能发现刚在 Vite root 创建的项目配置。
        if (isDev && overrides.config === undefined) {
            dependencies.add(normalizePath(path.resolve(directory, CONFIG_NAME)))
        }
        return { settings: resolveOptions(options), dependencies, excluded }
    }

    return {
        name: 'px-to-units',
        configResolved(config) {
            directory = config.root
            isDev = config.command === 'serve'
            filter = createFilter(include, exclude, { resolve: directory })
            project = loadProject()
        },
        watchChange(id) {
            if (project?.dependencies.has(normalizePath(id))) project = undefined
        },
        // 使用默认顺序，在 Vite 完成预处理后、注入或提取 CSS 前转换。
        transform(code, id) {
            if (!isCSSRequest(id) || assetRequest.test(id)) return null
            const file = id.split(/[?#]/, 1)[0].replaceAll('\\', '/')
            if (/(^|\/)node_modules\//.test(file) || !filter(file)) return null
            // CSS 转义也能拼出 px，例如 32p\78。
            if (!/px|\\/i.test(code)) return null

            project ??= loadProject()
            const { settings, dependencies, excluded } = project
            // 即使本次被配置排除，也需在配置变更后重新检查该入口。
            for (const dependency of dependencies) this?.addWatchFile?.(dependency)
            if (exclude === undefined && excluded(file)) return null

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
