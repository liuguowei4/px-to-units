import type { FilterPattern, Plugin } from 'vite'
import type { ConvertOptions, Unit as TargetUnit } from './index.js'

declare function pxToUnits(options?: pxToUnits.Options): Plugin

declare namespace pxToUnits {
    type Unit = TargetUnit

    interface Options extends ConvertOptions {
        /** 匹配样式入口路径，相对路径以 Vite root 为基准 */
        include?: FilterPattern
        /** 排除匹配的样式入口，优先于 include */
        exclude?: FilterPattern
    }
}

export = pxToUnits
