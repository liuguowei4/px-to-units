import { build } from 'esbuild'
import { Resvg } from '@resvg/resvg-js'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const cwd = fileURLToPath(new URL('.', import.meta.url))
const { metafile } = await build({
    absWorkingDir: cwd,
    entryPoints: ['extension.js'],
    outfile: 'dist/extension.js',
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    bundle: true,
    // 核心及各语法解析器共用同一个 PostCSS 实例。
    alias: { postcss: join(cwd, '../node_modules/postcss') },
    external: ['vscode'],
    minify: true,
    metafile: true
})

// 只收集实际打进扩展的第三方库，构建工具不会进入 VSIX。
const packages = new Set()
for (const path of Object.keys(metafile.inputs)) {
    const pkg = path.match(/^(.+\/)?node_modules\/((?:@[^/]+\/)?[^/]+)/)
    if (pkg) packages.add(pkg[0])
}
const notices = await Promise.all([...packages].sort().map(async dir => {
    const files = await readdir(join(cwd, dir))
    const license = files.find(name => /^licen[cs]e(\.(txt|md))?$/i.test(name))
    if (!license) throw new Error('找不到许可证 ' + dir)
    const pkg = JSON.parse(await readFile(join(cwd, dir, 'package.json'), 'utf8'))
    return pkg.name + '@' + pkg.version + '\n' + await readFile(join(cwd, dir, license), 'utf8')
}))
const logo = await readFile(join(cwd, '../web/logo.svg'))
const icon = new Resvg(logo, { fitTo: { mode: 'width', value: 256 } }).render().asPng()
await writeFile(join(cwd, 'dist/icon.png'), icon)
await writeFile(join(cwd, 'dist/THIRD-PARTY-NOTICES.txt'), notices.join('\n\n'))
