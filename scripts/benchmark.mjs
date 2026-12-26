import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// node scripts/benchmark.mjs [另一份已安装依赖的 index.js 路径]
const local = fileURLToPath(new URL('../index.js', import.meta.url))
const files = 320
const rules = 640

function sample(index, converted = false) {
    const sizes = index % 2 === 0
        ? 'width: 50%; margin: 1rem auto; border: none;'
        : converted
            ? 'width: 20.00vw; margin: -4.00vw auto; border: 1px solid;'
            : 'width: 75px; margin: -15px auto; border: 1px solid;'
    return `.card-${index} { ${sizes} color: #333; display: block; }\n`.repeat(rules)
}

async function benchmark(baseline) {
    const parent = resolve(tmpdir())
    const root = await mkdtemp(join(parent, 'px-to-units-bench-'))
    const source = join(root, 'src')
    const paths = Array.from({ length: files }, (_, i) => join('group-' + (i % 10), i + '.css'))
    try {
        let bytes = 0
        for (const [i, path] of paths.entries()) {
            const input = join(source, path)
            const css = sample(i)
            bytes += Buffer.byteLength(css)
            await mkdir(dirname(input), { recursive: true })
            await writeFile(input, css)
        }
        console.log(`${process.version} · ${files} 个文件 · ${(bytes / 2 ** 20).toFixed(2)} MiB · 一半文件含 px`)
        const entries = baseline ? [resolve(baseline), local] : [local]
        for (const [i, entry] of entries.entries()) {
            const output = join(root, 'out-' + i)
            // 每个版本使用独立进程，生成输入和校验输出都不计入耗时或峰值内存。
            const stats = execFileSync(process.execPath, [process.argv[1], '--measure', entry, source, output], { encoding: 'utf8' })
            for (const [n, path] of paths.entries()) {
                const result = await readFile(join(output, path), 'utf8')
                if (result !== sample(n, true)) throw new Error(`转换结果不一致 ${path}`)
            }
            console.log(entry, stats.trim())
        }
    } finally {
        if (dirname(root) === parent && basename(root).startsWith('px-to-units-bench-')) {
            await rm(root, { recursive: true, force: true, maxRetries: 3 })
        }
    }
}

if (process.argv[2] === '--measure') {
    const [, , , entry, path, output] = process.argv
    const { convertDirectory } = await import(pathToFileURL(entry))
    const start = performance.now()
    const results = await convertDirectory({ path, output, width: 375, precision: 2 })
    const ms = performance.now() - start
    const peak = process.resourceUsage().maxRSS / 1024
    if (results.length !== files) throw new Error(`仅返回 ${results.length} 个文件`)
    console.log(`${ms.toFixed(0)} ms · 峰值 RSS ${peak.toFixed(1)} MiB`)
} else {
    await benchmark(process.argv[2])
}
