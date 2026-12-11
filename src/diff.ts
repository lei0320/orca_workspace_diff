// Unified diff -> the rows a two-column (GitHub split) view needs. Pure string work, so the
// worker can hand the panel ready-to-render rows and the parser stays testable on its own.
import { diffWordsWithSpace } from './vendor/jsdiff.cjs'

/** One side of a split row: a line number plus the text, and why it is there.
 *  `segs` is the word-level diff inside a changed line (GitHub's darker word marks). */
export type Seg = { v: string; k: 'ctx' | 'add' | 'del' }
/** One syntax token with both themes' colors (light `l`, dark `d`); see src/highlight.ts. */
export type Tok = { t: string; l: string; d: string }
export type Cell = { n: number; text: string; kind: 'ctx' | 'del' | 'add'; segs?: Seg[]; toks?: Tok[] }
export type Row = { left: Cell | null; right: Cell | null }
export type Hunk = { header: string; rows: Row[] }

export type FileDiff = {
  path: string
  oldPath?: string
  status: 'A' | 'M' | 'D' | 'R'
  binary: boolean
  additions: number
  deletions: number
  hunks: Hunk[]
  /** Lines below the last hunk (old side): the tail an Expand band can still reveal. */
  after?: number
  /** Content fingerprint for the "Viewed" mark: counts alone miss an edit of equal size. */
  stamp?: string
}

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/
const MAX_CELL = 500

/** The view cut this cell's text at MAX_CELL: display is fine, a write must not use it. */
export function cellCut(cellText: string): boolean {
  return cellText.length === MAX_CELL + 1 && cellText.endsWith('…')
}

/** A cut cell still identifies its line: the file's text starts with what the cell shows. */
export function cellMatches(text: string, cellText: string): boolean {
  return text === cellText || (cellCut(cellText) && text.startsWith(cellText.slice(0, -1)))
}

function cell(n: number, text: string, kind: Cell['kind']): Cell {
  return { n, text: text.length > MAX_CELL ? `${text.slice(0, MAX_CELL)}…` : text, kind }
}

/** Git quotes paths with special characters C-style, octal escapes being UTF-8 bytes. */
const decoder = new TextDecoder()
function unquote(raw: string): string {
  if (!raw.startsWith('"') || !raw.endsWith('"')) return raw
  const body = raw.slice(1, -1)
  const bytes: number[] = []
  const push = (text: string) => {
    for (const byte of new TextEncoder().encode(text)) bytes.push(byte)
  }
  for (let i = 0; i < body.length; i++) {
    const char = body[i]
    if (char !== '\\') {
      push(char)
      continue
    }
    const next = body[++i]
    // Git's C-style quoting: the named escapes, then octal for the rest. A missing entry here
    // turns the escape into its letter, which is a different (wrong) path to open or revert.
    const named = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '\\': 92, '"': 34 }[next]
    if (named !== undefined) bytes.push(named)
    else if (next >= '0' && next <= '7') {
      bytes.push(parseInt(body.slice(i, i + 3), 8))
      i += 2
    } else push(next)
  }
  return decoder.decode(new Uint8Array(bytes))
}

function stripPrefix(raw: string, prefix: 'a/' | 'b/'): string {
  const path = unquote(raw.trim())
  return path.startsWith(prefix) ? path.slice(prefix.length) : path
}

export function parseDiff(text: string): FileDiff[] {
  const files: FileDiff[] = []
  let file: FileDiff | null = null
  let hunk: Hunk | null = null
  let oldNo = 0
  let newNo = 0
  let dels: Cell[] = []
  let adds: Cell[] = []

  // A change block is all the removed lines of one spot plus all the added ones; pairing them
  // index by index is what makes the two columns line up.
  const flush = () => {
    if (!hunk) return
    const count = Math.max(dels.length, adds.length)
    for (let i = 0; i < count; i++) {
      const left = dels[i] ?? null
      const right = adds[i] ?? null
      // Only paired change lines carry word marks; a lone +/- line has nothing to compare with.
      if (left && right && left.text !== right.text) markWords(left, right)
      hunk.rows.push({ left, right })
    }
    dels = []
    adds = []
  }

  // jsdiff's word split, kept as two per-side segment lists so each column renders its own marks.
  function markWords(left: Cell, right: Cell) {
    try {
      const parts = diffWordsWithSpace(left.text, right.text)
      const leftSegs: Seg[] = []
      const rightSegs: Seg[] = []
      for (const part of parts) {
        if (part.removed) leftSegs.push({ v: part.value, k: 'del' })
        else if (part.added) rightSegs.push({ v: part.value, k: 'add' })
        else {
          leftSegs.push({ v: part.value, k: 'ctx' })
          rightSegs.push({ v: part.value, k: 'ctx' })
        }
      }
      if (leftSegs.some((seg) => seg.k !== 'ctx')) left.segs = leftSegs
      if (rightSegs.some((seg) => seg.k !== 'ctx')) right.segs = rightSegs
    } catch {
      // A word split is decoration only; any failure leaves the plain text.
    }
  }

  const startFile = (path: string): FileDiff => {
    flush()
    hunk = null
    const next: FileDiff = { path, status: 'M', binary: false, additions: 0, deletions: 0, hunks: [] }
    files.push(next)
    return next
  }

  for (const line of text.split('\n')) {
    const trimmed = line.endsWith('\r') ? line.slice(0, -1) : line

    if (trimmed.startsWith('diff --git ')) {
      // "diff --git a/x b/y"; the ---/+++ lines refine it (and a rename changes the name).
      const match = /^diff --git (".*?"|\S+) (".*?"|\S+)$/.exec(trimmed)
      file = startFile(match ? stripPrefix(match[2], 'b/') : '')
      continue
    }
    if (!file) continue

    if (trimmed.startsWith('@@')) {
      flush()
      const match = HUNK.exec(trimmed)
      if (!match) continue
      oldNo = Number(match[1])
      newNo = Number(match[3])
      hunk = { header: `@@ -${match[1]}${match[2] ? `,${match[2]}` : ''} +${match[3]}${match[4] ? `,${match[4]}` : ''} @@ ${match[5]}`.trimEnd(), rows: [] }
      file.hunks.push(hunk)
      continue
    }
    if (!hunk) {
      if (trimmed.startsWith('new file mode')) file.status = 'A'
      else if (trimmed.startsWith('deleted file mode')) file.status = 'D'
      else if (trimmed.startsWith('rename from ')) file.status = 'R'
      else if (trimmed.startsWith('rename to ')) file.path = unquote(trimmed.slice('rename to '.length))
      else if (trimmed.startsWith('--- ')) {
        const path = trimmed.slice(4)
        if (path !== '/dev/null') file.oldPath = stripPrefix(path, 'a/')
        else file.status = 'A'
      } else if (trimmed.startsWith('+++ ')) {
        const path = trimmed.slice(4)
        if (path === '/dev/null') file.status = 'D'
        else if (file.status !== 'R') file.path = stripPrefix(path, 'b/')
      } else if (trimmed.startsWith('Binary files ') || trimmed === 'GIT binary patch') {
        file.binary = true
      }
      continue
    }

    const marker = trimmed[0]
    const body = trimmed.slice(1)
    if (marker === '+') {
      adds.push(cell(newNo++, body, 'add'))
      file.additions++
    } else if (marker === '-') {
      dels.push(cell(oldNo++, body, 'del'))
      file.deletions++
    } else if (marker === ' ') {
      flush()
      hunk.rows.push({ left: cell(oldNo++, body, 'ctx'), right: cell(newNo++, body, 'ctx') })
    } else if (marker === '\\') {
      // "\ No newline at end of file"
    } else {
      // Anything else ends the hunk body (and the next "diff --git" starts a new file).
      flush()
      hunk = null
    }
  }
  flush()
  return files.filter((f) => f.path).map((f) => ({ ...f, stamp: fileStamp(f) }))
}

/** FNV-1a over the rows: cheap, stable, and it moves when any line does. */
export function fileStamp(file: FileDiff): string {
  let hash = 0x811c9dc5
  const feed = (text: string): void => {
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i)
      hash = Math.imul(hash, 0x01000193) >>> 0
    }
  }
  for (const hunk of file.hunks) {
    for (const row of hunk.rows) {
      feed(row.left ? row.left.kind + row.left.text : '')
      feed('\u0000')
      feed(row.right ? row.right.kind + row.right.text : '')
      feed('\u0001')
    }
  }
  return hash.toString(36)
}

/** A row's identity inside its file: stable across re-renders and layout switches. */
export function rowId(row: Row): string {
  return (row.left ? row.left.n : '') + '-' + (row.right ? row.right.n : '')
}

/** A file git has never seen, shown the way GitHub shows an added file. */
export function addedFileDiff(path: string, text: string): FileDiff {
  const lines = text.split('\n')
  if (lines.length && lines[lines.length - 1] === '') lines.pop()
  const rows: Row[] = lines.map((line, i) => ({ left: null, right: cell(i + 1, line.replace(/\r$/, ''), 'add') }))
  const file: FileDiff = {
    path,
    status: 'A',
    binary: false,
    additions: lines.length,
    deletions: 0,
    hunks: rows.length ? [{ header: `@@ -0,0 +1,${rows.length} @@`, rows }] : []
  }
  return { ...file, stamp: fileStamp(file) }
}

/** A run of rows a person picked in the panel, as the chat should read them. */
export type ContextAnswer = { stale?: boolean; lines?: string[]; error?: string }
export type Selection = { repo?: string; path: string; hash?: string; rows: Row[] }
export type BlameAnswer = {
  stale?: boolean
  author?: string
  /** epoch seconds */
  when?: number
  summary?: string
  hash?: string
  uncommitted?: boolean
  error?: string
}

/** A split row as unified lines: a change block keeps both its old and its new side. */
function unified(row: Row): string[] {
  const out: string[] = []
  if (row.left && row.left.kind !== 'ctx') out.push('-' + row.left.text)
  if (row.right && row.right.kind !== 'ctx') out.push('+' + row.right.text)
  if (!out.length) {
    const shown = row.right || row.left
    out.push(' ' + (shown ? shown.text : ''))
  }
  return out
}

/** Picked rows -> one markdown block per file, ready to paste into a chat. */
export function formatSelection(files: Selection[]): string {
  const blocks = files.map((file) => {
    const body = file.rows.flatMap(unified)
    const name = file.repo ? file.repo + '/' + file.path : file.path
    // A pick from a commit view names the commit, so the reader can `git show` the source.
    const at = file.hash ? ' @ ' + file.hash.slice(0, 7) : ''
    return `\`\`\`diff\n${name}${at}\n${body.join('\n')}\n\`\`\``
  })
  return blocks.join('\n\n')
}
