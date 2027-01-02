const { TokenType } = require('@csstools/css-tokenizer')

// 按值中的位置选择单位。先匹配声明级规则，显式规则始终作用于整条声明。
function compileAxes(resolve) {
    const x = { ...resolve({ unit: 'vw' }), rule: 'enhanced:translateX' }
    const y = { ...resolve({ unit: 'vh' }), rule: 'enhanced:translateY' }
    const z = { unit: false, rule: 'enhanced:translateZ' }
    const shadow = { unit: false, rule: 'enhanced:drop-shadow' }
    const axes = [x, y, z]

    return property => {
        const prop = property.toLowerCase()
        const individual = prop === 'translate'
        const filter = /^(?:-webkit-)?(?:backdrop-)?filter$/.test(prop)
        if (!individual && !filter && prop !== 'transform' && prop !== '-webkit-transform') return

        // 每层函数独立记录分量，避免 calc / var 内部的逗号被当成外层的分隔符。
        const stack = []
        let scope = individual ? { list: true, axis: 0 } : {}
        return ([type, , , , data]) => {
            if (type === TokenType.Comment || type === TokenType.Whitespace) return
            if (type === TokenType.CloseParen) {
                const parent = stack.pop() ?? {}
                // 回退值可能已占用 X、Y 两个分量，后面的尺寸应从 Z 开始。
                if (scope.isFallback) parent.axis = scope.axis
                scope = parent
                return
            }
            if (type === TokenType.Comma) {
                // var(--offset, 10px 20px) 的回退值可以提供整个平移列表。
                if (scope.fallback) scope = scope.fallback
                else if (scope.axis !== undefined && !scope.list) scope.axis++
                return
            }

            const { axis, list } = scope
            const target = axis === undefined ? scope.target : axes[axis]
            if (list) scope.axis++
            if (type === TokenType.Function || type === TokenType.OpenParen) {
                const fn = type === TokenType.Function ? data.value.toLowerCase() : ''
                stack.push(scope)
                scope = { target }
                if (fn === 'var' && axis !== undefined) scope.fallback = { axis, list, isFallback: true }
                if (filter && fn === 'drop-shadow') scope.target = shadow
                if (!filter && !individual) {
                    if (fn === 'translate' || fn === 'translate3d') scope.axis = 0
                    else if (fn === 'translatex') scope.target = x
                    else if (fn === 'translatey') scope.target = y
                    else if (fn === 'translatez') scope.target = z
                }
            }
            return target
        }
    }
}

module.exports = { compileAxes }
