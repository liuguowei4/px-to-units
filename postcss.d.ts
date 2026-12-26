import type { Plugin } from 'postcss'
import type { ConvertOptions } from './index.js'

declare function pxToUnits(options?: pxToUnits.Options): Plugin

declare namespace pxToUnits {
    const postcss: true
    type Options = ConvertOptions
}

export = pxToUnits
