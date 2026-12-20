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
