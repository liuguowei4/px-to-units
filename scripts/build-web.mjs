import { build } from 'esbuild'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

// 仅发布静态页面和它的依赖，所有 URL 相对于 Pages 的项目子目录。
const { metafile } = await build({
    entryPoints: ['web/app.js', 'web/worker.js', 'web/style.css'],
    entryNames: '[name]-[hash]',
    assetNames: '[name]-[hash]',
    outdir: 'dist',
    bundle: true,
    minify: true,
    target: 'es2022',
    format: 'esm',
    platform: 'browser',
    loader: { '.woff2': 'file' },
    define: { 'process.env.NODE_ENV': '"production"' },
    metafile: true
})

let html = await readFile('web/index.html', 'utf8')
for (const [file, { entryPoint }] of Object.entries(metafile.outputs)) {
    if (entryPoint) html = html.replace('./' + basename(entryPoint), './' + basename(file))
}

// 将字体和打包进网页的第三方库的许可证一起部署。
const dirs = new Set(['@fontsource-variable/jetbrains-mono', '@fontsource-variable/space-grotesk'])
for (const file of Object.keys(metafile.inputs)) {
    const match = /^node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(file)
    if (match) dirs.add(match[1])
}
const licenses = await Promise.all([...dirs].sort().map(async pkg => {
    const dir = join('node_modules', pkg)
    for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) {
        try {
            return pkg + '\n' + await readFile(join(dir, name), 'utf8')
        } catch (error) {
            if (error.code !== 'ENOENT') throw error
        }
    }
    throw new Error('Missing license for ' + pkg)
}))
await Promise.all([
    writeFile('dist/index.html', html),
    writeFile('dist/licenses.txt', licenses.join('\n\n')),
    copyFile('web/logo.svg', 'dist/logo.svg'),
    copyFile('web/pixels.svg', 'dist/pixels.svg')
])
