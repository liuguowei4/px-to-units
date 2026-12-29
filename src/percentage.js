const { TokenType } = require('@csstools/css-tokenizer')

// 只在可识别的布局属性和函数中换算百分比。自定义属性的使用位置未知。
const layoutProperties = [
    /^(?:min-|max-)?(?:width|height|inline-size|block-size)$/,
    /^(?:top|right|bottom|left|flex-basis|gap|row-gap|column-gap)$/,
    /^(?:margin|padding|scroll-padding)(?:-(?:top|right|bottom|left))?$/,
    /^(?:margin|padding|scroll-padding|inset)(?:-(?:block|inline)(?:-start|-end)?)?$/,
    /^border-(?:(?:top|bottom)-(?:left|right)-|(?:start|end)-(?:start|end)-)?radius$/,
    /^(?:background-size|background-position(?:-x|-y)?|object-position)$/,
    /^grid-(?:auto|template)-(?:columns|rows)$/
]
const mathFunctions = new Set(['calc', 'min', 'max', 'clamp', 'var', 'env', 'fit-content'])
// 水平书写模式下仅保留以包含块宽度为参考的常见属性。
const widthBased = /^(?:(?:min-|max-)?width|left|right|(?:margin|padding)(?:-(?:top|bottom|left|right))?)$/
const deny = () => false

function percentageGuard(property, strict = false) {
    const prop = property.toLowerCase()
    if (strict && !widthBased.test(prop)) return deny
    const grid = prop.startsWith('grid-')
    const allowed = [layoutProperties.some(pattern => pattern.test(prop))]
    // 跟踪括号层级，避免将未知函数中的长度或 translateZ 的长度替换为百分比。
    return ([type, , , , data]) => {
        if (type === TokenType.Function) {
            const fn = data.value.toLowerCase()
            const translate = prop === 'transform' && allowed.length === 1 && /^translate[xy]?$/.test(fn)
            const track = grid && (fn === 'minmax' || fn === 'repeat')
            allowed.push(translate || (allowed.at(-1) && (mathFunctions.has(fn) || track)))
        } else if (type === TokenType.OpenParen) {
            allowed.push(allowed.at(-1))
        } else if (type === TokenType.CloseParen && allowed.length > 1) {
            allowed.pop()
        }
        return allowed.at(-1)
    }
}

module.exports = { percentageGuard }
