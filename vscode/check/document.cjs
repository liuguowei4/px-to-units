const test = require('node:test')
const assert = require('node:assert/strict')
const { analyzeDocument } = require('../document')

test('HTML 和 Vue 只处理样式块，保护脚本、注释、属性、外部文件和未知语言', () => {
    const source = [
        '<template><p style="width: 32px">🐈 18px</p></template>',
        '<script>const s = "<style>.x{width:36px}</style>"</script>',
        '<!-- <style>.x{width:44px}</style> -->',
        '<style src="./theme.css" />',
        '<style lang="stylus">p\n  margin 12px</style>',
        '<style scoped>.a{width:48px; border:1px solid}</style>',
        '<style lang="scss">// 99px\n.b { .child { margin: -24px; } }</style>'
    ].join('\r\n')
    for (const language of ['html', 'vue']) {
        const items = analyzeDocument(source, language, { unit: 'rem', precision: 1 })
        assert.deepEqual(items.map(item => item.value), ['3.0rem', '-1.5rem'])
        assert.deepEqual(items.map(item => source.slice(item.start, item.end)), ['48px', '-24px'])
    }
    assert.deepEqual(analyzeDocument(source, 'javascript'), [])
})

test('SCSS 和 Less 的嵌套规则与单行注释', () => {
    for (const lang of ['scss', 'less']) {
        const css = '.a{ // 40px\n &:hover { padding: 96px; } // 80px\n}'
        assert.deepEqual(analyzeDocument(css, lang).map(item => item.value), ['5.0000vw'])
    }
})

test('多个样式块中存在语法错误时不产生部分编辑，并定位到所在行', () => {
    const source = '<style>.a{width:64px}</style>\n\n<style>\n.a{ width: 12px;</style>'
    assert.throws(() => analyzeDocument(source, 'vue'), { name: 'CssSyntaxError', line: 4 })
})

test('多行声明中的 // 注释不会导致后续尺寸错位', () => {
    const css = '.x { margin: 12px // 48px\r\n 24px // 8px\r\n 72px }'
    for (const lang of ['scss', 'less']) {
        const items = analyzeDocument(css, lang)
        assert.deepEqual(items.map(item => css.slice(item.start, item.end)), ['12px', '24px', '72px'])
    }
})

test('可同时定位 Vue 中保留的百分比边框和实际转换的宽度', () => {
    const source = '📐<style lang="scss">.a{border:8px solid}</style>\r\n<style>.b{width:48px}</style>'
    const options = { unit: '%' }
    assert.deepEqual(analyzeDocument(source, 'vue', options).map(item => item.value), ['2.5000%'])
    const [border, width] = analyzeDocument(source, 'vue', { ...options, includeSkipped: true })
    assert.equal(border.warning.code, 'UNSUPPORTED_PERCENTAGE')
    assert.equal(source.slice(border.start, border.end), '8px')
    assert.equal(width.warning, undefined)
    assert.equal(source.slice(width.start, width.end), '48px')
})

test('Vue 多个样式块保留各自的规则、换算基准和原文位置', () => {
    const source = '📐<style lang="scss">.a{width:48px}</style>\r\n<style>.b{width:48px;height:80px}</style>'
    const items = analyzeDocument(source, 'vue', {
        mixed: true, trimZeros: true, width: 400, height: 800,
        rules: [{ property: 'width', selector: '.a', unit: 'rem', base: 24 }]
    })
    assert.deepEqual(items.map(i => [source.slice(i.start, i.end), i.value, i.unit, i.reference]), [
        ['48px', '2rem', 'rem', 24], ['48px', '12vw', 'vw', 400], ['80px', '10vh', 'vh', 800]
    ])
    assert.ok(items.every(item => item.rule))
})
