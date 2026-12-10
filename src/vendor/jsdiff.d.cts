// jsdiff 8.0.1 (https://github.com/kpdecker/jsdiff, BSD-3-Clause) — vendored minified build.
// Only the entry this plugin uses is declared.
export type WordPart = { value: string; added?: boolean; removed?: boolean; count?: number }
export declare function diffWordsWithSpace(oldStr: string, newStr: string, options?: { ignoreCase?: boolean }): WordPart[]
