// Types for the esbuild bundle of @shikijs/* 4.6.1 (MIT) — see README for how it is built.
// Only the surface workspace-diff uses; everything the bundle exports beyond this is ignored.
export type ShikiTheme = unknown
export type ShikiLang = unknown
export type ShikiToken = {
  content: string
  offset: number
  variants: { light: { color?: string }; dark: { color?: string } }
}
export type ShikiHighlighter = {
  codeToTokensWithThemes(
    code: string,
    options: { lang: string; themes: { light: ShikiTheme; dark: ShikiTheme } }
  ): ShikiToken[][]
}
export declare function createHighlighterCore(options: {
  langs: ShikiLang[]
  themes: ShikiTheme[]
  engine: unknown
}): Promise<ShikiHighlighter>
export declare function createJavaScriptRegexEngine(): unknown
export declare const githubLight: ShikiTheme
export declare const githubDark: ShikiTheme
export declare const typescript: ShikiLang
export declare const tsx: ShikiLang
export declare const javascript: ShikiLang
export declare const jsx: ShikiLang
export declare const json: ShikiLang
export declare const python: ShikiLang
export declare const go: ShikiLang
export declare const rust: ShikiLang
export declare const java: ShikiLang
export declare const c: ShikiLang
export declare const cpp: ShikiLang
export declare const css: ShikiLang
export declare const html: ShikiLang
export declare const xml: ShikiLang
export declare const markdown: ShikiLang
export declare const bash: ShikiLang
export declare const yaml: ShikiLang
export declare const sql: ShikiLang
export declare const toml: ShikiLang
export declare const dockerfile: ShikiLang
export declare const ini: ShikiLang
export declare const diffLang: ShikiLang
