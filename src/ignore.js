// 只有 * 有特殊含义。顺序查找字面片段，避免多个通配符带来的正则回溯。
function wildcard(pattern) {
    const [prefix, ...parts] = pattern.split(/\*+/)
    if (!parts.length) return value => value === prefix
    const suffix = parts.pop()
    return value => {
        if (!value.startsWith(prefix) || !value.endsWith(suffix)) return false
        let offset = prefix.length
        for (const part of parts) {
            const index = value.indexOf(part, offset)
            if (index < 0) return false
            offset = index + part.length
        }
        return offset <= value.length - suffix.length
    }
}

function matcher(value, name, property = false) {
    if (value === undefined) return
    const tests = []
    const folded = []
    for (const item of Array.isArray(value) ? value : [value]) {
        if (typeof item !== 'string' || !item.trim()) {
            throw new TypeError(`${name} 必须是非空字符串或非空字符串组成的数组`)
        }
        const pattern = item.trim()
        tests.push(wildcard(pattern))
        if (property) folded.push(wildcard(pattern.toLowerCase()))
    }
    if (!tests.length && name !== 'includeProperties') return
    return text => {
        // 依据命中的属性决定大小写规则，*Gap 也可能匹配 --themeGap。
        if (!property || text.startsWith('--')) return tests.some(test => test(text))
        const lower = text.toLowerCase()
        return folded.some(test => test(lower))
    }
}

function resolveIgnore(options) {
    const { convertCustomProperties = true } = options
    if (typeof convertCustomProperties !== 'boolean') {
        throw new TypeError('convertCustomProperties 必须是布尔值')
    }
    const include = matcher(options.includeProperties, 'includeProperties', true)
    const exclude = matcher(options.ignoreProperties, 'ignoreProperties', true)
    const selector = matcher(options.ignoreSelectors, 'ignoreSelectors')
    function property(prop) {
        if (!convertCustomProperties && prop.startsWith('--')) return 'CUSTOM_PROPERTY'
        if (exclude?.(prop)) return 'IGNORED_PROPERTY'
        if (include && !include(prop)) return 'NOT_INCLUDED'
    }
    return { property: include || exclude || !convertCustomProperties ? property : undefined, selector }
}

function scope(nodes, ignored) {
    return { nodes, index: 0, disabled: 0, skipNext: false, ignored }
}

// 每个容器独立管理指令。被忽略的子树无需遍历，子树内的指令也不会影响外层。
function walkDeclarations(root, { property, selector } = {}, visit, explain = false) {
    const stack = [scope(root.nodes)]
    while (stack.length) {
        const current = stack[stack.length - 1]
        if (current.index >= current.nodes.length) {
            stack.pop()
            continue
        }
        const node = current.nodes[current.index++]
        if (node.type === 'comment') {
            const text = node.text?.trim()
            if (text === 'px-to-units-disable') current.disabled++
            if (text === 'px-to-units-enable' && current.disabled) current.disabled--
            if (text === 'px-to-units-ignore-next' && !current.disabled) current.skipNext = true
            continue
        }
        // 只有诊断模式才遍历被忽略的子树，整棵子树沿用外层的跳过原因。
        const ignored = current.ignored || (current.disabled ? 'DISABLED' : current.skipNext ? 'IGNORE_NEXT' : undefined)
        current.skipNext = false
        if (ignored && !explain) continue
        if (node.type === 'decl') {
            const reason = ignored || property?.(node.prop)
            if (reason && !explain) continue
            try {
                visit(node, reason)
            } catch (error) {
                throw node.addToError(error)
            }
        } else {
            const reason = ignored || (selector && node.type === 'rule' && node.selectors.some(selector)
                ? 'IGNORED_SELECTOR' : undefined)
            if (reason && !explain) continue
            const children = node.nodes
            if (children?.length) stack.push(scope(children, reason))
        }
    }
}

module.exports = { matcher, resolveIgnore, walkDeclarations }
