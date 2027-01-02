const fs = require('node:fs')
const path = require('node:path')
const picomatch = require('picomatch')
const { resolveOptions } = require('./converter')

const CONFIG_NAME = 'px-to-units.config.json'
const cache = new Map()
const cacheLimit = 64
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
        // 只缓存文件内容，每次重新查找，子项目新增或删除配置后立即生效。
        const project = readProject(path.join(dir, CONFIG_NAME), true)
        if (project) return project
        if (dir === path.dirname(dir) || (stop && !path.relative(stop, dir))) return
    }
}

function parseProject(filename, source) {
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
    return { filename, options, filter: directoryFilter(options.exclude) }
}

function stableStamp(stat) {
    // 即使使用纳秒时间戳，同一时钟间隔内的等长改写也可能无法区分。
    // 刚写入时比对原文，等时间戳稳定后再读一次才允许跳过读取。
    const coarse = stat.mtimeNs % 1_000_000_000n === 0n && stat.ctimeNs % 1_000_000_000n === 0n
    const age = Date.now() - Math.max(Number(stat.mtimeMs), Number(stat.ctimeMs))
    if (age <= (coarse ? 2000 : 20)) return
    return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')
}

function readProject(filename, optional = false) {
    // 命中后移到末尾。文件已删除或校验失败时不再保留旧结果。
    let entry = cache.get(filename)
    if (entry) cache.delete(filename)
    try {
        const stat = fs.statSync(filename, { bigint: true, throwIfNoEntry: !optional })
        if (!stat) return
        if (!stat.isFile()) throw new Error('配置路径必须指向普通文件')
        const stamp = stableStamp(stat)
        if (!stamp || stamp !== entry?.stamp) {
            const source = fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, '')
            const project = source === entry?.source ? entry.project : parseProject(filename, source)
            entry = { stamp, source, project }
        }
        cache.set(filename, entry)
        if (cache.size > cacheLimit) cache.delete(cache.keys().next().value)
        return entry.project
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
    let project
    if (config !== false) {
        project = config ? readProject(path.resolve(start, config)) : findConfig(start, stopDir)
    }
    const { filename, filter } = project ?? {}
    const root = filename ? path.dirname(filename) : start
    // 不向调用方暴露缓存中的数组和规则对象，也不在其上合并单次覆盖项。
    const defaults = project ? structuredClone(project.options) : {}
    // 省略的 CLI 开关不能盖掉项目值。数组和规则表作为整体替换，避免改变规则顺序。
    const overrides = Object.fromEntries(Object.entries(provided).filter(([, value]) => value !== undefined))
    // v1 的别名也是显式参数。移除项目中的对应默认项，交给换算核心处理别名与新参数的优先级。
    if (overrides.replace !== undefined) delete defaults.unit
    if (overrides.divisor !== undefined) {
        delete defaults.width
        delete defaults.height
    }
    function excluded(file) {
        if (!filter) return false
        const relative = path.relative(root, file).split(path.sep).join('/')
        // 直接打开文件或从子目录启动时，也遵循上级目录的排除规则。
        for (let end = relative.indexOf('/'); end !== -1; end = relative.indexOf('/', end + 1)) {
            if (filter(relative.slice(0, end))) return true
        }
        return filter(relative)
    }
    return { filename, root, options: { ...defaults, ...overrides }, excluded }
}

function loadConfig({ cwd, config } = {}) {
    const { filename, options } = resolveProject({ config }, cwd)
    if (filename) return { filename, options }
}

module.exports = { CONFIG_NAME, resolveProject, loadConfig, directoryFilter }
