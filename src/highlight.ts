// Syntax highlighting in the worker: Shiki (the engine behind VS Code's web view) turns each
// line into tokens that carry BOTH theme colors, so the panel flips light/dark with one CSS
// variable and no second round trip. One highlighter instance serves every language it was
// built with (src/vendor/shiki.js); failures leave the plain text, never an error.
import {
  bash,
  c,
  cpp,
  css,
  createHighlighterCore,
  createJavaScriptRegexEngine,
  diffLang,
  dockerfile,
  githubDark,
  githubLight,
  go,
  html,
  ini,
  java,
  javascript,
  json,
  jsx,
  markdown,
  python,
  rust,
  sql,
  toml,
  tsx,
  typescript,
  xml,
  yaml
} from './vendor/shiki.js'
import type { ShikiHighlighter, ShikiLang } from './vendor/shiki.js'
import type { Cell, FileDiff, Tok } from './diff'

const LANGS: ShikiLang[] = [
  typescript, tsx, javascript, jsx, json, python, go, rust, java, c, cpp, css, html, xml,
  markdown, bash, yaml, sql, toml, dockerfile, ini, diffLang
]
const BY_EXT: Record<string, string> = {
  ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
  json: 'json', jsonc: 'json',
  py: 'python', pyi: 'python',
  go: 'go', rs: 'rust', java: 'java',
  c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp',
  css: 'css', html: 'html', htm: 'html', xml: 'xml', svg: 'xml', plist: 'xml',
  md: 'markdown', markdown: 'markdown',
  sh: 'bash', bash: 'bash', zsh: 'bash',
  yml: 'yaml', yaml: 'yaml',
  sql: 'sql', toml: 'toml', ini: 'ini', dockerfile: 'dockerfile',
  diff: 'diff', patch: 'diff'
}

/** Rough budget of decorated source text per file answer; the rest of a huge file stays plain. */
const MAX_HL_CHARS = 120_000

let core: Promise<ShikiHighlighter | null> | null = null
function highlighter(): Promise<ShikiHighlighter | null> {
  if (!core) {
    core = createHighlighterCore({
      langs: LANGS,
      themes: [githubLight, githubDark],
      engine: createJavaScriptRegexEngine()
    }).catch(() => null)
  }
  return core
}

export function langFor(path: string): string | null {
  const base = path.slice(path.lastIndexOf('/') + 1)
  if (base.toLowerCase() === 'dockerfile') return 'dockerfile'
  const dot = base.lastIndexOf('.')
  if (dot < 0) return null
  return BY_EXT[base.slice(dot + 1).toLowerCase()] ?? null
}

/** Merged same-color runs carry both themes' colors; a single run means plain text. */
function runs(raw: { content: string; variants: { light: { color?: string }; dark: { color?: string } } }[]): Tok[] | null {
  const out: Tok[] = []
  for (const token of raw) {
    const l = token.variants.light.color ?? ''
    const d = token.variants.dark.color ?? ''
    const last = out[out.length - 1]
    if (last && last.l === l && last.d === d) last.t += token.content
    else out.push({ t: token.content, l, d })
  }
  // One run is the theme's default foreground: the panel already paints plain text that way.
  return out.length > 1 ? out : null
}

const THEMES = { light: githubLight, dark: githubDark }

/**
 * Adds `toks` to every cell it can (changed and context rows alike) and mutates the rows in
 * place, so the snapshot cache keeps the result: a file is highlighted once, not per view.
 * Cells that already carry toks are skipped, which makes re-entry cheap.
 */
export async function decorateFile(file: FileDiff): Promise<void> {
  if (file.binary) return
  const lang = langFor(file.path)
  if (!lang) return
  const hl = await highlighter()
  if (!hl) return
  let used = 0
  for (const hunk of file.hunks) {
    // One call per hunk, not per row: a 6000-line file would otherwise cost 6000 calls, and
    // tokenizing the rows together keeps block comments and template strings colored right.
    const cells: Cell[] = []
    for (const row of hunk.rows) {
      const left = row.left
      const right = row.right
      // A context row shows one text twice: color one column, copy to the other.
      if (left && right && left.text === right.text && (left.toks || right.toks)) {
        const [src, dst] = left.toks ? [left, right] : [right, left]
        if (!dst.toks) dst.toks = src.toks
        continue
      }
      if (left && !left.toks && left.text) cells.push(left)
      if (right && !right.toks && right.text) cells.push(right)
    }
    if (!cells.length) continue
    const block = cells.map((cell) => cell.text).join('\n')
    if (used + block.length > MAX_HL_CHARS) return
    used += block.length
    let lines
    try {
      lines = hl.codeToTokensWithThemes(block, { lang, themes: THEMES })
    } catch {
      return // a language that will not tokenize will not for any line
    }
    cells.forEach((cell, i) => {
      const t = runs(lines[i] ?? [])
      if (t) cell.toks = t
    })
  }
}
