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
    /** 保留绝对值不超过 1px 的尺寸，默认 true */
    keepSmall?: boolean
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

/** 转换 CSS 声明值中的 px 尺寸，返回 CSS 字符串。 */
export function convert(css: string, options?: ConvertOptions): string

/** 转换单个 CSS 文件，返回输出文件路径。 */
export function convertFile(options: FileOptions): Promise<string>

/** 递归转换目录中的 CSS 文件，返回输出文件的绝对路径列表。 */
export function convertDirectory(options: FileOptions): Promise<string[]>
