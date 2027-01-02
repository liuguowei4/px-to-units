const test = require('node:test')
const assert = require('node:assert/strict')
const { runInNewContext } = require('node:vm')
const { buildSync } = require('esbuild')

// 在不含 Node.js 全局变量的环境中运行浏览器版转换器。
const { outputFiles } = buildSync({
    entryPoints: ['web/worker.js'],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    minify: true,
    write: false
})
function runWorker(source, options = {}) {
    let response
    const self = { postMessage(message) { response = message } }
    runInNewContext(outputFiles[0].text, { self, crypto })
    self.onmessage({ data: { id: 13, source, options } })
    assert.equal(response.id, 13)
    return response
}

test('网页支持纯数字、单个尺寸和 CSS 声明', () => {
    assert.equal(runWorker('24', { unit: 'rem', precision: 3 }).css, '1.500rem')
    assert.equal(runWorker(' -12.5px ').css, '-0.6510vw')
    assert.equal(runWorker('width:75px;', { width: 375 }).css, 'width:20.0000vw;')
    const result = runWorker('.a{border:1px solid red; width:24px}', { unit: 'rem', keepSmall: false })
    assert.equal(result.count, 2)
    assert.equal(result.css, '.a{border:0.0625rem solid red; width:1.5000rem}')
})

test('网页语法错误包含位置和原因，不返回可复制的结果', () => {
    const { error, css } = runWorker('/* demo */\n.box { width: 192px;')
    assert.equal(error.line, 2)
    assert.equal(error.column, 1)
    assert.equal(error.message, 'Unclosed block')
    assert.equal(css, undefined)
})

test('网页百分比保留受保护的属性，单值和参考公式可正常试算', () => {
    const options = { unit: '%', width: 400, precision: 1 }
    assert.equal(runWorker('80px', options).css, '20.0%')
    const result = runWorker('.card{width:80px;border:2px solid}', options)
    assert.equal(result.formula, '100px ≈ 25.0%')
    assert.equal(result.css, '.card{width:20.0%;border:2px solid}')
    assert.equal(result.count, 1)
    assert.equal(result.warnings.UNSUPPORTED_PERCENTAGE, 1)
    assert.equal(result.warnings.ROUNDED_TO_ZERO, 0)
})

test('网页仅为输入计数，低精度时隐藏会导致归零的参考式', () => {
    const result = runWorker('-4px', { width: 50000, precision: 0 })
    assert.equal(result.css, '-4px')
    assert.equal(result.formula, '')
    assert.equal(result.count, 0)
    assert.equal(result.warnings.ROUNDED_TO_ZERO, 1)
})

test('网页去掉小数尾零时同步更新单值、CSS 和参考公式，不改变精度保护', () => {
    const options = { unit: 'rem', precision: 4, trimZeros: true }
    assert.equal(runWorker('24', options).css, '1.5rem')
    const result = runWorker('margin:16px 40px;', options)
    assert.equal(result.css, 'margin:1rem 2.5rem;')
    assert.equal(result.formula, '100px ≈ 6.25rem')
    const rounded = runWorker('2px', { ...options, precision: 0 })
    assert.equal(rounded.css, '2px')
    assert.equal(rounded.warnings.ROUNDED_TO_ZERO, 1)
})

test('网页严格百分比按宽度试算，提示高度和平移，忽略注释保护的声明不计入警告', () => {
    const options = { unit: '%', width: 400, trimZeros: true, strictPercent: true }
    assert.equal(runWorker('80px', options).css, '20%')
    const source = '.a{width:80px;height:80px;transform:translateX(80px);/* px-to-units-ignore-next */top:80px}'
    const result = runWorker(source, options)
    assert.equal(result.css, source.replace('width:80px', 'width:20%'))
    assert.equal(result.count, 1)
    assert.equal(result.warnings.UNSUPPORTED_PERCENTAGE, 2)
    assert.equal(result.formula, '100px ≈ 25%')
})

test('网页混合模式按属性采用宽度、高度和根字号，单值按宽度试算', () => {
    const options = { mixed: true, unit: 'vw', width: 400, height: 800, base: 20, trimZeros: true }
    const single = runWorker('80', options)
    assert.equal(single.css, '20vw')
    assert.equal(single.formula, '100px ≈ 25vw')
    const result = runWorker('.a{width:80px;height:80px;font-size:30px;border:2px solid;box-shadow:0 8px 12px}', options)
    assert.equal(result.css, '.a{width:20vw;height:10vh;font-size:1.5rem;border:2px solid;box-shadow:0 8px 12px}')
    assert.equal(result.count, 3)
    assert.equal(result.formula, '')
})

test('网页混合模式尊重忽略注释、细线和舍入保护', () => {
    const source = 'a{/* px-to-units-ignore-next */width:192px;height:1px;top:2px;font-size:16px}'
    const result = runWorker(source, { mixed: true, precision: 0 })
    assert.equal(result.css, source.replace('16px', '1rem'))
    assert.equal(result.count, 1)
    assert.equal(result.warnings.ROUNDED_TO_ZERO, 1)
})

test('网页增强混合按三种基准换算，保留无单位行高、Z 轴平移和投影', () => {
    const options = { mixed: 'enhanced', width: 400, height: 800, base: 20, trimZeros: true }
    const source = '.a{inline-size:80px;block-size:80px;line-height:30px;transform:translate3d(8px,16px,4px);filter:drop-shadow(0 4px 8px)}.b{line-height:1.5}'
    const result = runWorker(source, options)
    assert.equal(result.css, '.a{inline-size:20vw;block-size:10vh;line-height:1.5rem;transform:translate3d(2vw,2vh,4px);filter:drop-shadow(0 4px 8px)}.b{line-height:1.5}')
    assert.equal(result.count, 5)
    assert.equal(result.formula, '')
    assert.equal(runWorker('80px', options).formula, '100px ≈ 25vw')
    const classic = runWorker('line-height:30px;transform:translate(8px,16px)', { ...options, mixed: true })
    assert.equal(classic.css, 'line-height:7.5vw;transform:translate(2vw,4vw)')
})
