const { once } = require('node:events')
const { previewFiles } = require('../src/files')

function* diffLines({ input, target, source, css }) {
    const lines = text => text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
    const before = lines(source)
    const after = lines(css)
    yield '--- ' + input
    yield '+++ ' + target

    // 通常只替换同一行中的尺寸。若 CSS 十六进制转义吞掉了换行，
    // 去除首尾相同行后将中间部分作为一段差异，避免逐行错位和二次方比较。
    let oldEnd = before.length
    let newEnd = after.length
    while (oldEnd && newEnd && before[oldEnd - 1] === after[newEnd - 1]) {
        oldEnd--
        newEnd--
    }
    const end = Math.max(oldEnd, newEnd)
    let i = 0
    while (i < end) {
        if (i < oldEnd && i < newEnd && before[i] === after[i]) {
            i++
            continue
        }
        const start = i
        if (oldEnd !== newEnd) {
            i = end
        } else {
            while (i < end && before[i] !== after[i]) i++
        }
        const oldStop = Math.min(i, oldEnd)
        const newStop = Math.min(i, newEnd)
        yield `@@ -${start + 1},${oldStop - start} +${start + 1},${newStop - start} @@`
        for (let j = start; j < oldStop; j++) yield '-' + before[j]
        for (let j = start; j < newStop; j++) yield '+' + after[j]
    }
}

async function preview(options, diff) {
    let files = 0
    let changed = 0
    let count = 0
    let warnings = 0
    console.log('转换预览 · 不写入文件')
    for await (const file of previewFiles(options)) {
        files++
        count += file.count
        warnings += file.warningCount
        if (file.count) changed++
        const status = file.count ? `转换 ${file.count} 处` : '无变化'
        const conflict = file.exists ? ' · 目标已存在，正式写入时将拒绝覆盖' : ''
        console.log(`${file.input} → ${file.target} · ${status} · ${file.warningCount} 条警告${conflict}`)
        if (diff && file.count) {
            for (const line of diffLines(file)) {
                if (!process.stdout.write(line + '\n')) await once(process.stdout, 'drain')
            }
        }
    }
    console.log(`共 ${files} 个 CSS 文件，${changed} 个有变化，转换 ${count} 处，${warnings} 条警告。`)
}

module.exports = { preview }
