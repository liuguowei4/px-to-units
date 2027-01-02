const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { convert, createConverter } = require('px-to-units')

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8').replaceAll('\r\n', '\n')
const card = read('examples/card.css').trimEnd()
const expected = convert(card, {
    config: false, mixed: 'enhanced', width: 375, height: 800, trimZeros: true
})

for (const name of ['README.md', 'README.en.md']) {
    test(name + ' 首页的输入和输出与随包示例一致，JSON 项目配置可用', () => {
        const doc = read(name)
        const sample = doc.match(/```diff\n([\s\S]*?)\n```/)[1].split('\n')
        const take = sign => sample.filter(line => !line.startsWith(sign)).map(line => line.slice(1)).join('\n')
        assert.equal(take('+'), card)
        assert.equal(take('-'), expected)
        for (const [, json] of doc.matchAll(/```json\n([\s\S]*?)\n```/g)) {
            createConverter({ config: false, ...JSON.parse(json) }).convert(card)
        }
    })
}
