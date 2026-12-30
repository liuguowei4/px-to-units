const { createHash, randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { convertResolved } = require('../src/converter')
const { fileOptions, singleJob, directoryJobs, existingEntry } = require('../src/files')

function stamp(stat) {
    return [stat.dev, stat.ino, stat.mtimeMs, stat.ctimeMs, stat.size].join(':')
}

function digest(content) {
    return createHash('sha256').update(content).digest('hex')
}

// 尚未生成的输出目录从最近的已有上级目录推算真实路径。
async function resolveDirectory(dir) {
    const entry = await existingEntry(dir)
    if (entry?.isDirectory()) return fs.realpath(dir)
    const parent = path.dirname(dir)
    if (entry || parent === dir) throw new Error(`监听路径不能是文件或符号链接：${dir}`)
    return path.join(await resolveDirectory(parent), path.basename(dir))
}

async function save(target, css, written) {
    const dir = path.dirname(target)
    const previous = written.get(target)
    const current = await existingEntry(target)
    if (!current) {
        await fs.mkdir(dir, { recursive: true })
        await fs.writeFile(target, css, { flag: 'wx' })
    } else {
        // 仅更新本进程创建且仍保持原样的普通文件。重启不会接管已有输出。
        const conflict = new Error(`目标已存在或被修改，未覆盖：${target}。移走冲突文件后请重新保存源文件。`)
        if (!current.isFile() || previous?.stamp !== stamp(current)) throw conflict
        const temp = path.join(dir, `.px-to-units-${randomUUID()}.tmp`)
        const handle = await fs.open(temp, 'wx')
        try {
            try {
                await handle.writeFile(css)
            } finally {
                await handle.close()
            }
            const actual = digest(await fs.readFile(target))
            const latest = await fs.lstat(target)
            if (actual !== previous.digest || !latest.isFile() || stamp(latest) !== previous.stamp) throw conflict
            await fs.rename(temp, target)
        } catch (error) {
            await fs.rm(temp, { force: true })
            throw error
        }
    }
    written.set(target, { stamp: stamp(await fs.lstat(target)), digest: digest(css) })
}

async function watch(options, flushWarnings) {
    const { path: input } = options
    const stat = await fs.lstat(input)
    if (!stat.isDirectory() && !stat.isFile()) throw new Error('监听输入必须是普通文件或目录')
    const sourceDir = stat.isFile() ? path.dirname(path.resolve(input)) : path.resolve(input)
    const outputParent = path.dirname(path.resolve(options.output ?? input))
    const roots = new Map()
    for (const dir of new Set([sourceDir, outputParent])) roots.set(dir, await resolveDirectory(dir))
    const written = new Map()
    let seen = new Map()
    let previousConfig
    let stopped = false
    const stop = () => { stopped = true }

    // 每轮重新枚举以支持编辑器的原子保存、目录新增和文件重建。仅重读有变化的输入。
    async function scan() {
        for (const [dir, expected] of roots) {
            if (path.relative(expected, await resolveDirectory(dir))) throw new Error(`监听路径指向已改变：${dir}`)
        }
        const config = fileOptions(options, stat.isDirectory())
        const { project, settings, concurrency } = config
        const single = stat.isFile() ? singleJob(config) : null
        if (single && path.relative(input, single.target) === '') throw new Error('输出文件不能与输入文件相同')
        const jobs = single ? [single] : await directoryJobs(config, 'watch')
        // 仅在新配置通过校验后重新转换，错误配置不会污染上一轮的结果。
        const signature = JSON.stringify([project.filename, project.options])
        if (previousConfig !== undefined && previousConfig !== signature) {
            seen.clear()
            console.log('项目配置已变更，重新转换')
        }
        previousConfig = signature
        const next = new Map()
        async function update({ input, target }) {
            try {
                if (written.has(input)) return
                const info = await existingEntry(input)
                if (!info?.isFile()) return
                const key = stamp(info)
                next.set(input, key)
                if (key === seen.get(input)) return
                const source = await fs.readFile(input, 'utf8')
                const { css } = convertResolved(source, settings, input)
                await save(target, css, written)
                console.log(`已更新：${target}`)
            } catch (error) {
                console.error(`监听转换失败 ${input}：${error.message}`)
            }
        }
        for (let i = 0; i < jobs.length && !stopped; i += concurrency) {
            await Promise.all(jobs.slice(i, i + concurrency).map(update))
        }
        seen = next
        flushWarnings?.()
    }

    process.on('SIGINT', stop)
    process.on('SIGTERM', stop)
    try {
        await scan()
        console.log(`正在监听 ${input}，按 Ctrl+C 停止`)
        let lastError
        while (!stopped) {
            await delay(500)
            if (stopped) break
            try {
                await scan()
                lastError = undefined
            } catch (error) {
                if (lastError !== error.message) console.error(`监听扫描失败：${error.message}`)
                lastError = error.message
            }
        }
    } finally {
        process.off('SIGINT', stop)
        process.off('SIGTERM', stop)
    }
}

module.exports = { watch }
