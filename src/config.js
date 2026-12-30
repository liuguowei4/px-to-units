const fs = require('node:fs')
const path = require('node:path')
const picomatch = require('picomatch')
const { resolveOptions } = require('./converter')

const CONFIG_NAME = 'px-to-units.config.json'
const keys = new Set([
    '$schema', 'unit', 'width', 'height', 'base', 'precision', 'trimZeros', 'percentBase',
    'strictPercent', 'keepSmall', 'minPx', 'maxPx', 'includeProperties', 'ignoreProperties',
    'ignoreSelectors', 'convertCustomProperties', 'mixed', 'rules', 'exclude', 'concurrency'
])

function directoryFilter(exclude) {
    if (exclude === undefined) return
    const patterns = Array.isArray(exclude) ? exclude : [exclude]
    if (patterns.some(pattern => typeof pattern !== 'string' || !pattern.trim())) {
        throw new TypeError('exclude 必须是非空的路径匹配模式或模式数组')
    }
    if (patterns.length) {
        return picomatch(patterns.map(pattern => pattern.replaceAll('\\', '/')), {
            dot: true, nonegate: true, windows: false
        })
    }
}

function findConfig(start, stop) {
    // 编辑器指定工作区边界时，不能在工作区之外查找配置。
    if (stop) {
        stop = path.resolve(stop)
        const relative = path.relative(stop, start)
        if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return
    }
    for (let dir = start; ; dir = path.dirname(dir)) {
        const file = path.join(dir, CONFIG_NAME)
        if (fs.statSync(file, { throwIfNoEntry: false })) return file
        if (dir === path.dirname(dir) || (stop && !path.relative(stop, dir))) return
    }
}

function readProject(filename) {
    try {
        if (!fs.statSync(filename).isFile()) throw new Error('配置路径必须指向普通文件')
        const source = fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, '')
        const data = JSON.parse(source)
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TypeError('配置必须是 JSON 对象')
        for (const key of Object.keys(data)) {
            if (!keys.has(key)) throw new Error(`未知配置项 "${key}"`)
        }
        const { $schema, ...options } = data
        if ($schema !== undefined && typeof $schema !== 'string') throw new TypeError('$schema 必须是字符串')
        if (options.concurrency !== undefined &&
            (!Number.isInteger(options.concurrency) || options.concurrency < 1 || options.concurrency > 16)) {
            throw new RangeError('concurrency 必须是 1 到 16 之间的整数')
        }
        resolveOptions(options)
        return { options, filter: directoryFilter(options.exclude) }
    } catch (cause) {
        throw new Error(`无法加载项目配置 ${filename}：${cause.message}`, { cause })
    }
}

function resolveProject(options = {}, startDir = process.cwd(), stopDir) {
    const start = path.resolve(startDir)
    const { config, ...provided } = options
    if (config !== undefined && config !== false && (typeof config !== 'string' || !config.trim())) {
        throw new TypeError('config 必须是配置文件路径或 false')
    }
    const filename = config === false ? undefined : config ? path.resolve(start, config) : findConfig(start, stopDir)
    const root = filename ? path.dirname(filename) : start
    const project = filename ? readProject(filename) : {}
    // 省略的 CLI 开关不能盖掉项目值。数组和规则表作为整体替换，避免改变规则顺序。
    const overrides = Object.fromEntries(Object.entries(provided).filter(([, value]) => value !== undefined))
    // v1 的别名也是显式参数。移除项目中的对应默认项，交给换算核心处理别名与新参数的优先级。
    if (project.options && overrides.replace !== undefined) delete project.options.unit
    if (project.options && overrides.divisor !== undefined) {
        delete project.options.width
        delete project.options.height
    }
    function excluded(file) {
        if (!project.filter) return false
        const relative = path.relative(root, file).split(path.sep).join('/')
        // 直接打开文件或从子目录启动时，也遵循上级目录的排除规则。
        for (let end = relative.indexOf('/'); end !== -1; end = relative.indexOf('/', end + 1)) {
            if (project.filter(relative.slice(0, end))) return true
        }
        return project.filter(relative)
    }
    return { filename, root, options: { ...project.options, ...overrides }, excluded }
}

function loadConfig({ cwd, config } = {}) {
    const { filename, options } = resolveProject({ config }, cwd)
    if (filename) return { filename, options }
}

module.exports = { CONFIG_NAME, resolveProject, loadConfig, directoryFilter }
