import type { FilterPattern, Plugin } from 'vite'

declare function pxToUnits(options?: pxToUnits.Options): Plugin

declare namespace pxToUnits {
    type Unit = `${'' | 's' | 'l' | 'd'}v${'w' | 'h' | 'i' | 'b' | 'min' | 'max'}` | 'rem' | '%'

    interface Options {
        /** 目标单位，默认 vw */
        unit?: Unit
        /** 设计稿宽度，默认 1920 */
        width?: number
        /** 设计稿高度，默认 1080 */
        height?: number
        /** rem 根字号，默认 16 */
        base?: number
        /** 小数位数，取 0 至 10，默认 4 */
        precision?: number
        /** 保留绝对值不超过 1px 的尺寸，默认 true */
        keepSmall?: boolean
        /** 匹配样式入口路径，相对路径以 Vite root 为基准 */
        include?: FilterPattern
        /** 排除匹配的样式入口，优先于 include */
        exclude?: FilterPattern
    }
}

export = pxToUnits
