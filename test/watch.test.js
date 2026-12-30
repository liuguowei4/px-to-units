const test = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')

const cli = path.resolve(__dirname, '../bin/cli.js')

async function workspace(t) {
    const parent = path.resolve(os.tmpdir())
    const dir = await fs.mkdtemp(path.join(parent, 'px-watch-'))
    const children = []
    t.after(async () => {
        for (const child of children) await child.stop()
        assert.equal(path.dirname(dir), parent)
        assert.ok(path.basename(dir).startsWith('px-watch-'))
        await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 })
    })
    function start(...args) {
        const child = spawn(process.execPath, [cli, '--watch', ...args], { cwd: dir, windowsHide: true })
        const closed = once(child, 'close')
        let log = ''
        for (const stream of [child.stdout, child.stderr]) {
            stream.setEncoding('utf8').on('data', text => { log += text })
        }
        const watcher = {
            async wait(pattern) {
                const deadline = Date.now() + 10000
                while (!pattern.test(log) && child.exitCode == null && Date.now() < deadline) await delay(25)
                assert.match(log, pattern)
            },
            async stop() {
                if (child.exitCode == null && child.signalCode == null) child.kill('SIGINT')
                const [code] = await closed
                // 在 Windows 上，子进程的 kill() 直接结束进程，无法模拟终端 Ctrl+C。
                if (process.platform !== 'win32') assert.equal(code, 0, log)
                return log
            }
        }
        children.push(watcher)
        return watcher
    }
    return { file: name => path.join(dir, name), start }
}

test('监听会发现配置新增、修改和移除，配置损坏时保留上次结果', async t => {
    const { file, start } = await workspace(t)
    const config = file('px-to-units.config.json')
    const read = () => fs.readFile(file('out.css'), 'utf8')
    await fs.writeFile(file('a.css'), 'a{width:192px;font-size:16px}')
    const watcher = start('a.css', '-o', 'out.css', '--trim-zeros')
    await watcher.wait(/正在监听/)
    assert.equal(await read(), 'a{width:10vw;font-size:0.8333vw}')
    await fs.writeFile(config, '{"mixed":true}')
    await watcher.wait(/项目配置已变更[\s\S]*已更新/)
    assert.equal(await read(), 'a{width:10vw;font-size:1rem}')
    await fs.writeFile(config, '{"rules":{"width":"bad"}}')
    await watcher.wait(/监听扫描失败.*rules/)
    assert.equal(await read(), 'a{width:10vw;font-size:1rem}')
    await fs.writeFile(config, '{"rules":{"width":false,"font-size":"rem"},"base":8}')
    await watcher.wait(/(项目配置已变更[\s\S]*?已更新[\s\S]*?){2}/)
    assert.equal(await read(), 'a{width:192px;font-size:2rem}')
    await fs.unlink(config)
    await watcher.wait(/(项目配置已变更[\s\S]*?已更新[\s\S]*?){3}/)
    assert.equal(await read(), 'a{width:10vw;font-size:0.8333vw}')
})

test('单文件监听支持原子保存，语法错误保留上次结果，手工修改的输出不会被覆盖', async t => {
    const { file, start } = await workspace(t)
    const input = file('a.css')
    const target = file('a.rem.css')
    await fs.writeFile(input, 'a{width:24px}')
    const watch = start('a.css', '-u', 'rem', '--trim-zeros')
    await watch.wait(/正在监听/)
    assert.equal(await fs.readFile(target, 'utf8'), 'a{width:1.5rem}')
    await fs.writeFile(input, 'a{')
    await watch.wait(/监听转换失败/)
    assert.equal(await fs.readFile(target, 'utf8'), 'a{width:1.5rem}')

    await fs.writeFile(file('save.tmp'), 'a{width:32px}')
    await fs.rename(file('save.tmp'), input)
    await watch.wait(/已更新[\s\S]*已更新/)
    assert.equal(await fs.readFile(target, 'utf8'), 'a{width:2rem}')

    await fs.writeFile(target, 'a{width:9rem}')
    await fs.writeFile(input, 'a{width:160px}')
    await watch.wait(/未覆盖/)
    assert.equal(await fs.readFile(target, 'utf8'), 'a{width:9rem}')
    assert.deepEqual(await fs.readdir(file('.')), ['a.css', 'a.rem.css'])
})

test('目录监听支持从空目录开始，只处理变化的 CSS，跳过排除项和输出子树', async t => {
    const { file, start } = await workspace(t)
    await fs.mkdir(file('src'))
    const watch = start('src', '-o', 'src/dist', '--exclude', 'vendor/**', '--concurrency', '2')
    await watch.wait(/正在监听/)
    await fs.mkdir(file('src/vendor'))
    await fs.writeFile(file('src/vendor/code.css'), 'x{width:48px}')
    await fs.mkdir(file('src/sub'))
    await fs.writeFile(file('src/sub/a.CSS'), 'a{width:192px}')
    await watch.wait(/已更新.*a\.CSS/)
    const target = file('src/dist/sub/a.CSS')
    assert.equal(await fs.readFile(target, 'utf8'), 'a{width:10.0000vw}')
    const before = await fs.stat(target)
    await fs.writeFile(file('src/b.css'), 'b{width:96px}')
    await watch.wait(/已更新.*b\.css/)
    assert.equal((await fs.stat(target)).mtimeMs, before.mtimeMs)

    await fs.unlink(file('src/sub/a.CSS'))
    await fs.writeFile(file('src/c.css'), 'c{width:48px}')
    await watch.wait(/已更新.*c\.css/)
    assert.equal(await fs.readFile(target, 'utf8'), 'a{width:10.0000vw}')
    assert.deepEqual(await fs.readdir(file('src/dist')), ['b.css', 'c.css', 'sub'])
    const log = await watch.stop()
    assert.equal(log.match(/已更新/g).length, 3, log)
})

test('重新启动监听时保留已有输出，并继续转换其他文件', async t => {
    const { file, start } = await workspace(t)
    await fs.mkdir(file('src'))
    await fs.writeFile(file('src/a.css'), 'a{width:192px}')
    const first = start('src')
    await first.wait(/已更新.*a\.css/)
    await first.stop()
    await fs.writeFile(file('src/a.css'), 'a{width:384px}')
    await fs.writeFile(file('src/b.css'), 'b{width:96px}')
    const second = start('src')
    await second.wait(/未覆盖/)
    await second.wait(/已更新.*b\.css/)
    assert.equal(await fs.readFile(file('src.vw/a.css'), 'utf8'), 'a{width:10.0000vw}')
    assert.equal(await fs.readFile(file('src.vw/b.css'), 'utf8'), 'b{width:5.0000vw}')
})

test('源文件消失后可以重建，父目录临时变为符号链接或文件时不会更新输出', async t => {
    const { file, start } = await workspace(t)
    const input = file('src/a.css')
    const target = file('out/a.css')
    await fs.mkdir(file('src'))
    await fs.mkdir(file('other'))
    await fs.writeFile(file('other/a.css'), 'a{width:96px}')
    await fs.writeFile(input, 'a{width:192px}')
    const watch = start('src/a.css', '-o', 'out/a.css')
    await watch.wait(/正在监听/)
    await fs.unlink(input)
    await fs.rmdir(file('src'))
    try {
        await fs.symlink(file('other'), file('src'), process.platform === 'win32' ? 'junction' : 'dir')
    } catch (error) {
        // 限制创建链接的文件系统改用普通文件占据原目录位置。
        if (!['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) throw error
        t.diagnostic('当前环境不允许创建符号链接，已改用普通文件验证目录替换保护')
        await fs.writeFile(file('src'), 'not a directory')
    }
    await watch.wait(/监听扫描失败.*符号链接/)
    assert.equal(await fs.readFile(target, 'utf8'), 'a{width:10.0000vw}')
    await fs.unlink(file('src'))
    await fs.mkdir(file('src'))
    await fs.writeFile(input, 'a{width:384px}')
    await watch.wait(/已更新[\s\S]*已更新/)
    assert.equal(await fs.readFile(target, 'utf8'), 'a{width:20.0000vw}')
})
