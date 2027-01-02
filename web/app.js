import { editor, replaceText, connectScrolling } from './editor.js'

const sample = `.card {
  width: 360px;
  height: 216px;
  padding: 24px 32px;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
}

.card__title {
  font-size: 24px;
  line-height: 36px;
  margin-bottom: 12px;
}`
const enhancedSample = `.card {
  inline-size: 360px;
  block-size: 216px;
  transform: translate3d(48px, 27px, 8px);
  filter: drop-shadow(0 4px 12px #0002);
}

.card__title {
  font-size: 24px;
  line-height: 36px;
  letter-spacing: 2px;
}`
const byId = id => document.getElementById(id)
const form = byId('options')
const fields = form.elements
const status = byId('status')
const worker = new Worker(document.documentElement.dataset.worker, { type: 'module' })
let request = 0
let timer
let fileName = 'style'
let converted = ''

const source = editor(byId('source'), sample, update => {
    if (update.selectionSet || update.docChanged) {
        const pos = update.state.selection.main.head
        const line = update.state.doc.lineAt(pos)
        byId('cursor').textContent = `行 ${line.number}，列 ${pos - line.from + 1}`
    }
    if (update.docChanged) schedule(100)
})
const result = editor(byId('result'), '')
const scrollToSource = connectScrolling(source, result, byId('sync'))

function showStatus(message, state = '') {
    status.textContent = message
    status.dataset.state = state
}

function updateOutput(css) {
    converted = css
    byId('download').disabled = byId('copy').disabled = !css
    replaceText(result, css)
    requestAnimationFrame(scrollToSource)
}

function enhancedMode() {
    return fields.unit.value === 'mixed' && fields.enhanced.checked
}

function schedule(delay = 0) {
    clearTimeout(timer)
    const id = ++request
    const unit = fields.unit.value
    const mixed = unit === 'mixed'
    const enhanced = enhancedMode()
    const dual = mixed || unit === 'vmin' || unit === 'vmax'
    const percent = unit === '%'
    const options = {
        unit: mixed ? 'vw' : unit,
        mixed: enhanced ? 'enhanced' : mixed,
        keepSmall: fields.keepSmall.checked,
        trimZeros: fields.trimZeros.checked,
        strictPercent: percent && fields.strictPercent.checked
    }
    const active = { width: dual || unit === 'vw' || percent, height: dual || unit === 'vh', base: mixed || unit === 'rem' }
    const widthLabel = percent ? '参考容器宽度' : '设计稿宽度'
    fields.strictPercent.parentElement.hidden = !percent
    fields.enhanced.parentElement.hidden = !mixed
    form.classList.toggle('mixed', mixed)
    byId('mixed-note').hidden = !mixed
    byId('classic-note').hidden = enhanced
    byId('enhanced-note').hidden = !enhanced
    fields.width.setAttribute('aria-label', widthLabel)
    byId('dimension').textContent = mixed ? '宽度 · 高度 · 根字号 (px)'
        : dual ? '设计稿宽 × 高' : active.base ? '根字号' : active.height ? '设计稿高度' : widthLabel
    for (const [name, visible] of Object.entries(active)) fields[name].parentElement.hidden = !visible
    byId('less').disabled = Number(fields.precision.value) <= 0
    byId('more').disabled = Number(fields.precision.value) >= 10
    byId('download').disabled = byId('copy').disabled = true
    byId('formula').textContent = ''
    let error
    for (const name of ['width', 'height', 'base', 'precision']) {
        const field = fields[name]
        const value = field.value.trim()
        const valid = name === 'precision'
            ? /^\d+$/.test(value) && Number(value) <= 10
            : /^\d*\.?\d+$/.test(value) && Number(value) > 0 && Number.isFinite(Number(value))
        field.removeAttribute('aria-invalid')
        if (active[name] === false) continue
        if (valid) options[name] = Number(value)
        else {
            field.setAttribute('aria-invalid', 'true')
            error = name === 'precision' ? '小数位数需为 0 到 10 的整数' : '请输入大于 0 的尺寸'
        }
    }
    if (error || !source.state.doc.length) {
        updateOutput('')
        showStatus(error || '等待输入', error ? 'error' : '')
        return
    }
    showStatus('转换中…')
    timer = setTimeout(() => {
        worker.postMessage({ id, source: source.state.doc.toString(), options })
    }, delay)
}

const reasons = {
    'Unclosed block': '缺少右花括号 }',
    'Unclosed bracket': '括号未闭合',
    'Unclosed comment': '注释未闭合',
    'Unclosed string': '字符串未闭合',
    'Missed semicolon': '缺少分号',
    'Unexpected }': '多余的右花括号 }',
    'Double colon': '多余的冒号'
}

worker.onmessage = ({ data }) => {
    if (data.id !== request) return
    if (data.error) {
        const { line, column, message } = data.error
        const reason = message.startsWith('Unknown word') ? '请检查 CSS 语法' : reasons[message] || message
        updateOutput('')
        showStatus(line ? `第 ${line} 行，第 ${column} 列 · ${reason}` : reason, 'error')
        return
    }
    updateOutput(data.css)
    const { UNSUPPORTED_PERCENTAGE: percent, ROUNDED_TO_ZERO: zero } = data.warnings
    const summary = [`已转换 ${data.count} 处`]
    if (percent) summary.push(`${percent} 处跳过百分比换算`)
    if (zero) summary.push(`${zero} 处为避免归零保留了原值，可提高精度`)
    showStatus(summary.join(' · '), percent || zero ? 'warning' : 'success')
    byId('formula').textContent = data.formula
}
worker.onerror = () => {
    updateOutput('')
    showStatus('转换器加载失败，请刷新页面', 'error')
}

form.addEventListener('submit', e => e.preventDefault())
form.addEventListener('input', () => schedule())
// reset 事件先于控件恢复默认值，等浏览器完成重置后再读取表单。
form.addEventListener('reset', () => setTimeout(() => schedule(), 0))
for (const [id, step] of [['less', -1], ['more', 1]]) {
    byId(id).onclick = () => {
        const n = Number(fields.precision.value)
        fields.precision.value = Math.max(0, Math.min(10, Number.isInteger(n) ? n + step : 4))
        schedule()
    }
}

let toastTimer
function notify(text) {
    const toast = byId('toast')
    toast.textContent = text
    toast.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toast.hidden = true }, 2300)
}

function setSource(text, name = 'style') {
    fileName = name
    replaceText(source, text)
    source.scrollDOM.scrollTop = 0
    source.focus()
}

byId('sample').onclick = () => setSource(enhancedMode() ? enhancedSample : sample)
byId('clear').onclick = () => setSource('')
byId('load').onclick = () => byId('file').click()
byId('file').onchange = e => {
    importFile(e.target.files)
    e.target.value = ''
}
async function importFile(files) {
    const file = files[0]
    if (files.length !== 1 || !/\.css$/i.test(file.name)) return notify('请一次导入一个 .css 文件')
    try {
        const text = await file.text()
        setSource(text, file.name.slice(0, -4) || 'style')
        notify(`已导入 ${file.name}`)
    } catch {
        notify('文件读取失败，请重新选择')
    }
}
const pane = document.querySelector('.source')
for (const event of ['dragover', 'dragleave', 'drop']) {
    document.addEventListener(event, e => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        pane.classList.toggle('drag', event === 'dragover')
        if (event === 'drop') importFile(e.dataTransfer.files)
    }, true)
}

async function copy(text, success) {
    try {
        await navigator.clipboard.writeText(text)
        notify(success)
    } catch {
        notify('无法访问剪贴板，请选中文字手动复制')
    }
}
byId('copy').onclick = () => copy(converted, '已复制转换结果')
byId('install').onclick = () => copy(byId('install').querySelector('code').textContent, '已复制安装命令')
byId('download').onclick = () => {
    const link = document.createElement('a')
    const suffix = fields.unit.value === '%' ? 'percent' : fields.unit.value
    link.download = `${fileName}.${suffix}.css`
    link.href = URL.createObjectURL(new Blob([converted], { type: 'text/css;charset=utf-8' }))
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}

const dialog = byId('info')
byId('guide').onclick = () => dialog.showModal()
byId('close').onclick = () => dialog.close()
dialog.onclick = e => { if (e.target === dialog) dialog.close() }

const theme = byId('theme')
function syncTheme() {
    const dark = document.documentElement.dataset.theme === 'dark'
    theme.title = dark ? '切换浅色模式' : '切换深色模式'
    theme.setAttribute('aria-label', theme.title)
}
theme.onclick = () => {
    const root = document.documentElement
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
    syncTheme()
    try { localStorage.setItem('px-theme', root.dataset.theme) } catch { /* 无存储权限时仅应用于当前页面 */ }
}
syncTheme()
schedule()
