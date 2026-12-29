export type Unit = `${'' | 's' | 'l' | 'd'}v${'w' | 'h' | 'i' | 'b' | 'min' | 'max'}` | 'rem' | '%'

export interface ConversionWarning {
    code: 'UNSUPPORTED_PERCENTAGE' | 'ROUNDED_TO_ZERO'
    message: string
    property: string
    /** 保留的原始尺寸，例如 2px */
    value: string
    unit: Unit
    file?: string
    /** 从 1 开始的行号 */
    line: number
    /** 从 1 开始的列号 */
    column: number
}

type NumericInput = number | `${number}`
type Pattern = string | readonly string[]

export interface ConvertOptions {
    /** 目标单位，默认 vw */
    unit?: Unit
    /** 设计稿宽度，默认 1920 */
    width?: NumericInput
    /** 设计稿高度，默认 1080 */
    height?: NumericInput
    /** rem 根字号，默认 16 */
    base?: NumericInput
    /** 小数位数，取 0 至 10 的整数，默认 4 */
    precision?: NumericInput
    /** 舍入后去掉小数末尾的零，默认 false */
    trimZeros?: boolean
    /** 百分比参考宽度，默认沿用 width */
    percentBase?: NumericInput
    /** 百分比仅转换宽度、左右偏移和常用内外边距，默认 false */
    strictPercent?: boolean
    /** 保留绝对值不超过 1px 的尺寸，默认 true */
    keepSmall?: boolean
    /** 尺寸绝对值的下限和上限均包含边界，仍遵循 keepSmall */
    minPx?: NumericInput
    maxPx?: NumericInput
    /** 只转换匹配的属性，* 匹配任意片段 */
    includeProperties?: Pattern
    /** 排除匹配的属性，优先于 includeProperties */
    ignoreProperties?: Pattern
    /** 匹配选择器时跳过整条规则（含子树） */
    ignoreSelectors?: Pattern
    /** 是否处理 CSS 自定义属性定义，默认 true */
    convertCustomProperties?: boolean
    /** 接收转换时的警告 */
    onWarning?: (warning: ConversionWarning) => void
    /** @deprecated 请使用 unit */
    replace?: Unit
    /** @deprecated 请使用 width 和 height */
    divisor?: NumericInput
}

export interface FileOptions extends ConvertOptions {
    /** 输入 CSS 文件或目录的路径 */
    path: string
    /** 输出文件或目录的路径，默认在输入旁另存 */
    output?: string
}

export interface DirectoryOptions extends FileOptions {
    /** 同时读写的文件数，取 1 到 16 的整数，默认 4 */
    concurrency?: number
    /** 相对于输入目录的排除模式，支持 glob，单文件不适用 */
    exclude?: Pattern
}

export interface ConversionChange {
    property: string
    before: string
    after: string
    /** 原文行号，从 1 开始 */
    line: number
    /** 原文列号，从 1 开始 */
    column: number
}

export interface ConversionPreview {
    css: string
    count: number
    changes: ConversionChange[]
    warnings: ConversionWarning[]
}

export interface FilePreview {
    input: string
    target: string
    /** 检查路径时目标是否已存在 */
    exists: boolean
    source: string
    css: string
    count: number
    warningCount: number
}

/** 转换 CSS 声明值中的 px 尺寸，返回 CSS 字符串。 */
export function convert(css: string, options?: ConvertOptions): string

/** 预览 CSS 转换，返回结果、每个改动的位置和全部警告。 */
export function preview(css: string, options?: ConvertOptions): ConversionPreview

/** 逐个预览单文件或目录中的 CSS，不写入文件。 */
export function previewFiles(options: DirectoryOptions): AsyncGenerator<FilePreview, void, unknown>

/** 转换单个 CSS 文件，返回输出文件路径。 */
export function convertFile(options: FileOptions): Promise<string>

/** 递归转换目录中的 CSS 文件，返回输出文件的绝对路径列表。 */
export function convertDirectory(options: DirectoryOptions): Promise<string[]>
