import { convert, convertFile, convertDirectory } from 'px-to-units'
import type { ConversionWarning, ConvertOptions, FileOptions, Unit } from 'px-to-units'
import pxToUnits from 'px-to-units/vite'
import type { Plugin } from 'vite'

const warnings: ConversionWarning[] = []
const unit: Unit = 'dvh'
const options: ConvertOptions = {
    unit, height: 812, precision: 2,
    onWarning(warning) {
        warnings.push(warning)
        const code: 'UNSUPPORTED_PERCENTAGE' | 'ROUNDED_TO_ZERO' = warning.code
        const file: string | undefined = warning.file
        const line: number = warning.line
        // @ts-expect-error 回调参数应具有明确的字段类型
        warning.column.toUpperCase()
    }
}

const css: string = convert('a { height: 192px }')
const result: string = convert(css, options)
const input: FileOptions = { ...options, path: 'a.css' }
const file: string = await convertFile(input)
const files: string[] = await convertDirectory({ ...options, path: 'src' })
const plugin: Plugin = pxToUnits({ ...options, include: 'src/**' })

// @ts-expect-error 只支持指定的目标单位
convert(css, { unit: 'px' })
// @ts-expect-error 不允许带单位的设计稿尺寸
convert(css, { width: '375px' })
// @ts-expect-error 文件转换是异步操作
const path: string = convertFile(input)
