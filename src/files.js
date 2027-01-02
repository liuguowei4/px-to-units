const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { resolveProject, directoryFilter } = require('./config')
const { convertResolved, resolveOptions } = require('./converter')

const outputCacheLimit = 4 * 1024 * 1024

function validateInput({ path: input, output, concurrency = 4 }) {
    if (typeof input !== 'string' || !input.trim()) {
        throw new TypeError('path 必须是有效的输入路径')
    }
    if (output !== undefined && (typeof output !== 'string' || !output.trim())) {
        throw new TypeError('output 必须是有效的输出路径')
    }
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) {
        throw new RangeError('concurrency 必须是 1 到 16 之间的整数')
    }
}

function fileOptions(options, directory) {
    validateInput(options)
    const { path: input, output } = options
    const start = directory ? path.resolve(input) : path.dirname(path.resolve(input))
    const config = typeof options.config === 'string' && options.config.trim()
        ? path.resolve(options.config) : options.config
    const project = resolveProject({ ...options, config }, start)
    const { concurrency = 4 } = project.options
    const settings = resolveOptions(project.options)
    const suffix = settings.mixed ? 'mixed' : settings.unit === '%' ? 'percent' : settings.unit
    const exclude = directoryFilter(options.exclude)
    const excluded = options.exclude === undefined && project.options.exclude ? project.excluded : undefined
    return { input, output, settings, suffix, concurrency, exclude, excluded, project }
}

function singleJob({ input, output, suffix, exclude, excluded }) {
    if (exclude) throw new Error('exclude 只适用于目录输入')
    if (excluded?.(input)) throw new Error(`项目配置已排除该文件：${input}`)
    const { dir, name } = path.parse(input)
    return { input, target: output ?? path.join(dir, `${name}.${suffix}.css`) }
}

async function convertFile(options) {
    const config = fileOptions(options, false)
    const { input, target } = singleJob(config)
    const source = await fs.readFile(input, 'utf8')
    const { css } = convertResolved(source, config.settings, input)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, css, { flag: 'wx' })
    return target
}

async function existingEntry(file) {
    try {
        return await fs.lstat(file)
    } catch (error) {
        if (error.code !== 'ENOENT') throw error
    }
}

function* batches(jobs, concurrency) {
    for (let i = 0; i < jobs.length; i += concurrency) yield jobs.slice(i, i + concurrency)
}

async function directoryJobs({ input, output, suffix, concurrency, exclude, excluded: projectExcluded }, mode) {
    const source = await fs.realpath(input)
    if (!output && source === path.parse(source).root) {
        throw new Error('转换根目录时请指定 output')
    }
    const destination = output ? path.resolve(output) : `${path.resolve(input)}.${suffix}`
    // 输入路径经过符号链接或 Windows 联接时也能排除输出目录。
    const excluded = await existingEntry(destination) ? await fs.realpath(destination) : destination
    if (path.relative(source, excluded) === '') {
        throw new Error('输出目录不能与输入目录相同')
    }

    const jobs = []
    const existingDirs = new Set()
    async function visit(dir, out) {
        const start = jobs.length
        const entries = await fs.readdir(dir, { withFileTypes: true })
        entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
        for (const entry of entries) {
            const input = path.join(dir, entry.name)
            if (projectExcluded?.(input)) continue
            if (exclude && exclude(path.relative(source, input).split(path.sep).join('/'))) continue
            const target = path.join(out, entry.name)
            if (entry.isDirectory()) {
                if (entry.name === 'node_modules' || entry.name === '.git') continue
                if (path.relative(input, excluded) === '') continue
                await visit(input, target)
            } else if (entry.isFile() && /\.css$/i.test(entry.name)) {
                jobs.push({ input, target, exists: false })
            }
        }
        // 没有 CSS 的子树不会写入，不应因同名文件阻止其他目录转换。
        if (jobs.length === start && !(mode === 'watch' && dir === source)) return
        const existing = await existingEntry(out)
        if (existing && !existing.isDirectory()) {
            throw new Error(`输出目录不能是文件或符号链接：${out}`)
        }
        if (existing) existingDirs.add(out)
    }
    await visit(source, destination)
    // 监听可以从空目录开始，且只在源文件有变化时才检查对应的目标文件。
    if (mode === 'watch') return jobs
    if (!jobs.length) throw new Error(`未找到 CSS 文件：${source}`)

    // 新目录下无需逐个 stat，真正落盘时仍然以排他方式创建文件。
    if (existingDirs.size) {
        for (const batch of batches(jobs, concurrency)) {
            await Promise.all(batch.map(async job => {
                if (existingDirs.has(path.dirname(job.target))) job.exists = !!await existingEntry(job.target)
            }))
            const conflict = batch.find(job => job.exists)
            if (mode === 'convert' && conflict) {
                throw Object.assign(new Error(`文件已存在：${conflict.target}`), { code: 'EEXIST', path: conflict.target })
            }
        }
    }
    return jobs
}

// 只并发读取一批。按遍历顺序转换，保证输出顺序、警告和报错位置稳定。
async function* readSources(jobs, concurrency) {
    for (const batch of batches(jobs, concurrency)) {
        const sources = await Promise.all(batch.map(job => fs.readFile(job.input, 'utf8')))
        for (const [i, job] of batch.entries()) yield { job, source: sources[i] }
    }
}

async function* previewFiles(options) {
    validateInput(options)
    const { explain = false } = options
    if (typeof explain !== 'boolean') throw new TypeError('explain 必须是布尔值')
    const stat = await fs.stat(options.path)
    const config = fileOptions(options, stat.isDirectory())
    const { settings, concurrency } = config
    let jobs
    if (stat.isDirectory()) {
        jobs = await directoryJobs(config, 'preview')
    } else if (stat.isFile()) {
        const job = singleJob(config)
        job.exists = !!await existingEntry(job.target)
        jobs = [job]
    } else {
        throw new Error('输入必须是 CSS 文件或目录')
    }
    for await (const { job, source } of readSources(jobs, concurrency)) {
        let warningCount = 0
        const onWarning = warning => {
            warningCount++
            settings.onWarning?.(warning)
        }
        const decisions = explain ? [] : undefined
        const result = convertResolved(source, { ...settings, onWarning, decisions }, job.input)
        if (decisions) result.decisions = decisions
        yield { ...job, source, ...result, warningCount }
    }
}

// 写入失败时先等同批任务结束，再清理暂存文件，避免与尚未完成的写入竞争。
async function writeBatch(batch, write) {
    const results = await Promise.allSettled(batch.map(write))
    const failed = results.find(result => result.status === 'rejected')
    if (failed) throw failed.reason
}

async function convertDirectory(options) {
    const config = fileOptions(options, true)
    const { settings, concurrency } = config
    const jobs = await directoryJobs(config, 'convert')
    const tempParent = path.resolve(os.tmpdir())
    let temp
    let cached = 0
    try {
        // 小批次直接缓存。超出预算的结果分批暂存，整批解析成功前不碰目标目录。
        let pending = []
        let index = 0
        const stage = item => fs.writeFile(item.file, item.css, { flag: 'wx' })
        for await (const { job, source } of readSources(jobs, concurrency)) {
            const { css } = convertResolved(source, settings, job.input)
            if (cached + Buffer.byteLength(css) <= outputCacheLimit) {
                job.data = Buffer.from(css)
                cached += job.data.length
            } else {
                temp ??= await fs.mkdtemp(path.join(tempParent, 'px-to-units-'))
                job.staged = path.join(temp, String(index++))
                pending.push({ file: job.staged, css })
                if (pending.length === concurrency) {
                    await writeBatch(pending, stage)
                    pending = []
                }
            }
        }
        if (pending.length) await writeBatch(pending, stage)

        const dirs = [...new Set(jobs.map(job => path.dirname(job.target)))]
        for (const batch of batches(dirs, concurrency)) {
            await writeBatch(batch, dir => fs.mkdir(dir, { recursive: true }))
        }
        for (const batch of batches(jobs, concurrency)) {
            await writeBatch(batch, job => job.staged
                ? fs.copyFile(job.staged, job.target, fs.constants.COPYFILE_EXCL)
                : fs.writeFile(job.target, job.data, { flag: 'wx' }))
        }
        return jobs.map(job => job.target)
    } finally {
        if (temp && path.dirname(temp) === tempParent && path.basename(temp).startsWith('px-to-units-')) {
            await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 })
        }
    }
}

module.exports = { convertFile, convertDirectory, previewFiles, fileOptions, singleJob, directoryJobs, existingEntry }
