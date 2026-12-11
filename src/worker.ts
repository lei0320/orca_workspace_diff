// Uncommitted changes (working tree + index vs HEAD) for the workspace the panel is showing.
// A workspace can be a multi-repo task folder, so it is a list of repositories, not one diff.
// A plugin request answer is capped at 1 MiB, so the snapshot carries only file summaries and the
// panel asks for one file's rows at a time from the cache the snapshot filled.
import { spawn } from 'node:child_process'
import { watch, type FSWatcher } from 'node:fs'
import { mkdir, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { addedFileDiff, formatSelection, parseDiff, rowId, type BlameAnswer, type ContextAnswer, type FileDiff, type Row, type Selection } from './diff'
import { decorateFile } from './highlight'
import { planRevert } from './revert'

// Orca's frames cannot write the system clipboard, and a chat's composer is not plugin-reachable,
// so the worker puts the block there itself: pbcopy on macOS, clip on Windows, wl-copy/xclip on Linux.
// WORKSPACE_DIFF_CLIP swaps the command so tests can use `cat` instead of the real clipboard.
function copyToSystemClipboard(text: string): Promise<boolean> {
  const command =
    process.env.WORKSPACE_DIFF_CLIP ||
    (process.platform === 'darwin' ? 'pbcopy' : process.platform === 'win32' ? 'clip' : 'wl-copy')
  return new Promise((resolve) => {
    const child = spawn(command, [], { stdio: ['pipe', 'ignore', 'ignore'] })
    // A command that exits before reading (or never started) makes the write fail on stdin:
    // an unhandled stream error there would take the whole worker down.
    child.stdin.on('error', () => {})
    child.on('error', () => {
      if (process.platform === 'linux' && !process.env.WORKSPACE_DIFF_CLIP) {
        // wl-copy is absent on X11; try xclip before giving up.
        const xclip = spawn('xclip', ['-selection', 'clipboard'], { stdio: ['pipe', 'ignore', 'ignore'] })
        xclip.stdin.on('error', () => {})
        xclip.on('error', () => resolve(false))
        xclip.on('exit', (code) => resolve(code === 0))
        xclip.stdin.end(text)
        return
      }
      resolve(false)
    })
    child.on('exit', (code) => resolve(code === 0))
    child.stdin.end(text)
  })
}

// The panel requests, declared once so the handlers below are typed.
declare module 'orca' {
  interface PluginRequests {
    /** Every repository in the focused workspace, file summaries only. */
    'diff.load': { output: DiffSnapshot }
    /** One file's aligned rows, from the cache the snapshot filled. `ws:false` hides
     *  whitespace-only changes (GitLens's toggle); it re-runs git for just this file,
     *  the cache stays untouched. */
    'diff.file': { input: { gen: number; root: string; path: string; ws?: boolean }; output: FileAnswer }
    /** GitHub-style local expand: `count` lines from line `from` (1-based), the skipped
     *  context a gap band stands for. `side:'old'` reads the HEAD text (a gap whose old and
     *  new line numbers drifted apart must not show worktree lines under old numbers). */
    'diff.context': { input: { gen: number; root: string; path: string; from: number; count: number; side?: 'old' | 'new' }; output: ContextAnswer }
    /** Picked rows, typed into the agent of the focused workspace as a diff block. */
    'diff.selection': { input: { files: Selection[]; copy?: boolean; draft?: boolean }; output: SelectionAnswer }
    /** GitHub's file action: open a file of the workspace in one of Orca's editor tabs. */
    'diff.open': { input: { workspaceId?: string; root?: string; path?: string }; output: { opened: boolean; error?: string } }
    /** GitLens's blame hover: who last touched one line. `side:'old'` blames the HEAD version. */
    'diff.blame': { input: { gen: number; root: string; path: string; side: 'old' | 'new'; line: number }; output: BlameAnswer }
    /** GitLens's file history: the commits that touched one file, newest first. */
    'diff.history': { input: { gen: number; root: string; path: string }; output: HistoryAnswer }
    /** One commit's version of one file (`git show`), rows just like the working diff. */
    'diff.commit': { input: { gen: number; root: string; path: string; hash: string }; output: FileAnswer }
    /** GitLens's stashes: the list per repository, then one stash's diff of one file. */
    'diff.stashes': { input: { gen: number; root: string }; output: StashAnswer }
    'diff.stash': { input: { gen: number; root: string; path: string; ref: string }; output: FileAnswer }
    /** Small ad-hoc copies (a file path): the panel frame blocks the clipboard, the worker does not. */
    'diff.copy': { input: { text: string }; output: { copied: boolean; error?: string } }
    /** GitLens / VS Code `Revert Selected Ranges`: the picked rows go back to their HEAD text.
     *  `ids` are the panel's row ids (`oldN-newN`), so the worker reverts the rows it cached. */
    'diff.revert': { input: { gen: number; root: string; path: string; ids: string[] }; output: WriteAnswer }
    /** `Restore Changes`: the whole worktree file back to one revision (HEAD by default). */
    'diff.restore': { input: { gen: number; root: string; path: string; ref?: string }; output: WriteAnswer }
    /** The one step of undo a write keeps in reach: refused when the file changed since. */
    'diff.undo': { input: {}; output: { ok: boolean; file?: string; remaining?: number; error?: string } }
  }
  interface PluginPanelEvents {
    /** A file of one of the workspace's repositories changed on disk, so the panel can reload. */
    'diff.changed': Record<string, never>
  }
}

export type FileSummary = {
  path: string
  oldPath?: string
  status: FileDiff['status']
  binary: boolean
  additions: number
  deletions: number
  stamp?: string
}
export type RepoSummary = { name: string; path: string; files: FileSummary[]; truncated?: boolean; error?: string }
export type DiffSnapshot = {
  gen: number
  workspace: { name: string; branch: string; path: string; workspaceId?: string } | null
  repos: RepoSummary[]
  truncated: boolean
  error?: string
}
export type FileAnswer = { stale?: boolean; file?: FileDiff; truncated?: boolean; /** rows the size cap dropped */ cut?: number; error?: string }
export type HistoryAnswer = { stale?: boolean; commits?: { h: string; a: string; t: number; s: string }[]; error?: string }
export type StashAnswer = {
  stale?: boolean
  stashes?: { ref: string; message: string; when: number; files: { path: string; status: FileDiff['status']; additions: number; deletions: number }[] }[]
  error?: string
}
/** `sent: false` keeps the text so the panel can copy it instead. */
export type SelectionAnswer = { text: string; sent: boolean; agent?: string; copied?: boolean; canType?: boolean; error?: string }
/** A write to the working tree: how many lines went back, how many came out. */
export type WriteAnswer = { stale?: boolean; ok?: boolean; error?: string; removed?: number; restored?: number }

const MAX_DIRS = 2000
const MAX_DEPTH = 8
const MAX_FILES = 300
const MAX_FILE_BYTES = 512_000
const MAX_DIFF_BYTES = 8_000_000
/** Rough text budget per file answer; the JSON of one answer must stay under 1 MiB. */
const MAX_ANSWER_CHARS = 300_000
// The well-known empty tree: git's own stand-in for a repository with no commits yet.
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'out', 'target', 'vendor', '.venv', 'venv', 'Pods'])

type GitResult = { code: number; stdout: string; stderr: string; capped?: boolean }

function git(cwd: string, args: string[], maxBytes = MAX_DIFF_BYTES): Promise<GitResult> {
  return new Promise((done) => {
    const child = spawn('git', args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_PAGER: 'cat' },
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let out = ''
    let err = ''
    let capped = false
    const timer = setTimeout(() => child.kill('SIGKILL'), 20_000)
    child.stdout.on('data', (chunk: Buffer) => {
      if (out.length < maxBytes) out += chunk.toString('utf8')
      else {
        // A giant diff: stop reading, keep what arrived, and say so up the chain.
        capped = true
        child.kill('SIGKILL')
      }
    })
    child.stderr.on('data', (chunk: Buffer) => {
      if (err.length < 8_000) err += chunk.toString('utf8')
    })
    child.on('error', (e) => {
      clearTimeout(timer)
      done({ code: -1, stdout: '', stderr: e.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      done({ code: code ?? -1, stdout: out, stderr: err, ...(capped ? { capped } : {}) })
    })
  })
}

async function isRepoRoot(dir: string): Promise<boolean> {
  const result = await git(dir, ['rev-parse', '--show-toplevel'])
  if (result.code !== 0) return false
  try {
    return (await realpath(result.stdout.trim())) === (await realpath(dir))
  } catch {
    return false
  }
}

/**
 * Repositories of a multi-project workspace at any depth: a `.git` entry marks one, so a walk
 * costs a stat per folder where asking git per folder would cost a process. The walk stops at a
 * repository (its own folders are its business, submodules included) and at build/vendor folders.
 */
async function findRepos(root: string): Promise<string[]> {
  const roots: string[] = []
  const budget = { dirs: MAX_DIRS }
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (depth < 0 || budget.dirs <= 0) return
    budget.dirs--
    const dotGit = await stat(join(dir, '.git')).catch(() => null)
    if (dotGit && (await isRepoRoot(dir))) {
      roots.push(dir)
      return
    }
    if (depth === 0) return
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (budget.dirs <= 0) return
      // Symlinks (shared config files) are not repos, and the walk never leaves the workspace.
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
      await walk(join(dir, entry.name), depth - 1)
    }
  }
  await walk(root, MAX_DEPTH)
  return roots
}

/** A watcher per repository, so the panel reloads when the session writes a file. */
let pushTimer: ReturnType<typeof setTimeout> | null = null

function watchRepos(roots: string[], notify: () => void): void {
  for (const [root, watcher] of state.watchers) {
    if (roots.includes(root)) continue
    watcher.close()
    state.watchers.delete(root)
  }
  for (const root of roots) {
    if (state.watchers.has(root)) continue
    // shortcut: recursive watch is cheap on macOS and Windows but walks the tree on Linux,
    // where the panel keeps its Refresh button; upgrade if Linux users ask for live diffs.
    if (process.platform === 'linux') continue
    try {
      const watcher = watch(root, { recursive: true }, () => {
        if (pushTimer) clearTimeout(pushTimer)
        pushTimer = setTimeout(notify, 400)
      })
      // A watcher must not keep the process (or a test) alive on its own.
      watcher.unref()
      watcher.on('error', () => {
        watcher.close()
        state.watchers.delete(root)
      })
      state.watchers.set(root, watcher)
    } catch {
      // No watcher for this repository: the manual refresh still works.
    }
  }
}

/** `git status --porcelain=v1 -z`: untracked paths; a rename carries its original in the next slot. */
function untrackedPaths(status: string): string[] {
  const parts = status.split('\0')
  const out: string[] = []
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]
    if (!entry) continue
    const xy = entry.slice(0, 2)
    if (xy.includes('R') || xy.includes('C')) i++
    else if (xy === '??') out.push(entry.slice(3))
  }
  return out
}

async function untrackedDiff(root: string, rel: string): Promise<FileDiff> {
  const empty: FileDiff = { path: rel, status: 'A', binary: false, additions: 0, deletions: 0, hunks: [] }
  try {
    const info = await stat(resolve(root, rel))
    if (!info.isFile()) return { ...empty, binary: true }
    if (info.size > MAX_FILE_BYTES) return { ...empty, binary: true }
    const bytes = await readFile(resolve(root, rel))
    if (bytes.includes(0)) return { ...empty, binary: true }
    return addedFileDiff(rel, bytes.toString('utf8'))
  } catch {
    return empty
  }
}

async function repoFiles(root: string): Promise<{ files: FileDiff[]; truncated?: boolean; error?: string }> {
  const [status, diff] = await Promise.all([
    git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all']),
    git(root, ['diff', 'HEAD', '--no-color', '--no-ext-diff', '-U3'])
  ])
  let out = diff
  if (out.code !== 0) {
    // A repository with no commits yet cannot diff against HEAD; the empty tree is what HEAD
    // would be, and `git diff <tree>` covers staged and worktree files exactly like `git diff HEAD`.
    out = await git(root, ['diff', EMPTY_TREE, '--no-color', '--no-ext-diff', '-U3'])
  }
  // Neither `git diff HEAD` nor the empty-tree diff worked: say so, or a broken repository
  // would render as a clean one.
  if (out.code !== 0) return { files: [], error: (out.stderr || status.stderr || 'diff_failed').trim() }
  const files = parseDiff(out.stdout)
  const untracked = untrackedPaths(status.stdout).slice(0, MAX_FILES)
  // Untracked files diff in parallel: reading N new files must not be one-by-one.
  files.push(...await Promise.all(untracked.map((rel) => untrackedDiff(root, rel))))
  files.sort((a, b) => a.path.localeCompare(b.path))
  // A cut list must not look complete: the panel says that it was cut.
  const truncated = out.capped === true || files.length > MAX_FILES
  return { files: files.slice(0, MAX_FILES), ...(truncated ? { truncated } : {}) }
}

function summarize(file: FileDiff): FileSummary {
  const { hunks: _hunks, after: _after, ...rest } = file
  return rest
}

/** The cache the snapshot leaves behind: full rows, fetched one file at a time. */
// The focused workspace's folder: `editor.open` wants paths relative to it.

/** `git blame --porcelain` header block for one line: first hex line, then key/value lines. */
function parseBlame(out: GitResult): BlameAnswer {
  if (out.code !== 0) return { error: 'no_blame' }
  let hash = ''
  let author = ''
  let when = 0
  let summary = ''
  for (const line of out.stdout.split('\n')) {
    const cut = line.indexOf(' ')
    const head = cut < 0 ? line : line.slice(0, cut)
    const rest = cut < 0 ? '' : line.slice(cut + 1)
    if (!hash) {
      if (/^[0-9a-f]{40}$/.test(head)) hash = head
      continue
    }
    if (head === 'author') author = rest
    else if (head === 'author-time') when = Number(rest) || 0
    else if (head === 'summary') {
      summary = rest
      break
    } else if (head === '') break
  }
  if (!hash) return { error: 'no_blame' }
  const uncommitted = /^0+$/.test(hash) || author.startsWith('Not Committed')
  return { author, when, summary, hash: hash.slice(0, 7), uncommitted }
}

async function snapshot(orca: OrcaWorkerApi): Promise<DiffSnapshot> {
  const context = await orca.host.call('workspace.readContext')
  if (!context) return { gen: 0, workspace: null, repos: [], truncated: false }
  const listing = await orca.host.call('workspace.list', {})
  const listed = listing.workspaces ?? []
  const match =
    (context.workspaceId ? listed.find((w) => w.id === context.workspaceId) : undefined) ??
    listed.find((w) => w.branch === context.branch && w.name === context.displayName) ??
    null
  if (!match) return { gen: 0, workspace: null, repos: [], truncated: listing.truncated === true }

  const name = match.name
  const branch = match.branch ?? ''
  const root = match.path
  if (!root || !(await stat(root).catch(() => null))?.isDirectory()) {
    return {
      gen: 0,
      workspace: { name, branch, path: root ?? '', ...(context.workspaceId ? { workspaceId: context.workspaceId } : {}) },
      repos: [],
      truncated: false,
      error: 'remote_workspace'
    }
  }

  state.root = root
  const gen = state.cache.gen + 1
  const repos = new Map<string, FileDiff[]>()
  const summaries: RepoSummary[] = []
  const roots = await findRepos(root)
  watchRepos(roots, () => orca.panels.post('diff.changed', {}))
  // Eight repositories at a time: git spawns overlap, one slow repository does not stall the rest.
  for (let start = 0; start < roots.length; start += 8) {
    const batch = await Promise.all(roots.slice(start, start + 8).map(async (repo) => ({ repo, ...(await repoFiles(repo)) })))
    for (const { repo, files, error, truncated } of batch) {
      repos.set(repo, files)
      // Two repositories can share a basename (`api` under two folders): the name the panel
      // filters by is the path inside the workspace, which no two repositories can share.
      const name = relative(root, repo) || basename(repo) || repo
      // An `undefined` field is not JSON: leave `error` out rather than set it to nothing.
      summaries.push({ name, path: repo, files: files.map(summarize), ...(truncated ? { truncated } : {}), ...(error ? { error } : {}) })
    }
  }
  state.cache = { gen, repos }
  // New commits can change who last touched a line: yesterday's blame is stale.
  state.blame.clear()
  return {
    gen,
    workspace: { name, branch, path: root, ...(context.workspaceId ? { workspaceId: context.workspaceId } : {}) },
    repos: summaries,
    truncated: false
  }
}

/** Lines of the HEAD version below the last hunk — what the tail Expand band offers. */
async function tailAfter(root: string, path: string, file: FileDiff): Promise<number | undefined> {
  if (file.status !== 'M' || file.binary || !file.hunks.length) return undefined
  let last = 0
  for (const hunk of file.hunks) {
    const match = /^@@ -(\d+)(?:,(\d+))?/.exec(hunk.header)
    if (match) last = Math.max(last, Number(match[1]) + (match[2] === undefined ? 1 : Number(match[2])) - 1)
  }
  if (!last) return undefined
  const out = await git(root, ['show', 'HEAD:' + path])
  if (out.code !== 0) return undefined
  const total = out.stdout.length ? out.stdout.split('\n').length - 1 : 0
  return Math.max(0, total - last)
}

async function bounded(file: FileDiff, root: string, path: string, tail = true): Promise<FileAnswer> {
  const after = tail ? await tailAfter(root, path, file) : undefined
  const whole = after ? { ...file, after } : file
  let used = 0
  let truncated = false
  let cut = 0
  const hunks = []
  for (const hunk of whole.hunks) {
    if (truncated) {
      cut += hunk.rows.length
      continue
    }
    const rows = []
    for (const row of hunk.rows) {
      // Syntax tokens ride with the row: each one re-serializes its text plus ~44 bytes of JSON keys.
      let size = 40
      for (const cell of [row.left, row.right]) {
        if (!cell) continue
        size += cell.text.length + (cell.toks ? cell.toks.reduce((n, t) => n + t.t.length + 44, 0) : 0)
      }
      if (used + size > MAX_ANSWER_CHARS) {
        // Cut here and stop: a later short row would slip in under the budget and land
        // past a hole nothing in the answer marks.
        truncated = true
        cut += 1
        continue
      }
      used += size
      rows.push(row)
    }
    if (rows.length) hunks.push({ header: hunk.header, rows })
  }
  const answerFile = { ...whole, hunks }
  // A truncated answer drops the tail band: it would claim lines the worker is not sending.
  // Dropped, not set to undefined — the panel bridge refuses an answer that is not JSON.
  if (truncated) delete answerFile.after
  return { file: answerFile, truncated, ...(cut ? { cut } : {}) }
}

/** A row's id in the panel (`oldN-newN`): the same string the picker keeps, so a request
 *  names rows the worker already has instead of shipping their text back. */
const stripCr = (line: string) => line.replace(/\r$/, '')

/** Everything this worker remembers between requests: the snapshot it cached and the workspace
 *  root it belongs to, the one step of undo each written file keeps, blame answers, and the
 *  file watchers. One object, so `deactivate` can drop the whole session in one line. */
const state = {
  cache: { gen: 0, repos: new Map<string, FileDiff[]>() } as { gen: number; repos: Map<string, FileDiff[]> },
  root: '',
  // The bytes each write replaced, newest last: one undo step puts back the latest write, so a
  // pick that spanned files comes back one file per click. `wrote` is what the write left
  // behind: undo refuses when the file moved on since.
  // `bytes: null` means the write created the file: undo removes it again.
  undo: [] as { file: string; bytes: Buffer | null; wrote: Buffer | null }[],
  blame: new Map<string, BlameAnswer>(),
  watchers: new Map<string, FSWatcher>()
}
// Bounded: a long review session must not hold every replaced byte of it.
const MAX_UNDO = 20
function pushUndo(entry: { file: string; bytes: Buffer | null; wrote: Buffer | null }): void {
  state.undo.push(entry)
  if (state.undo.length > MAX_UNDO) state.undo.shift()
}

/** A merge, rebase or cherry-pick in flight owns the index: a hand edit would confuse it. */
async function inConflict(root: string): Promise<boolean> {
  for (const marker of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'rebase-merge', 'rebase-apply']) {
    const out = await git(root, ['rev-parse', '--git-path', marker])
    if (out.code !== 0) continue
    if (await stat(resolve(root, out.stdout.trim())).catch(() => null)) return true
  }
  return false
}

/** Keeps the replaced bytes under .git, so a wrong write is one copy away from undone. */
async function backup(root: string, path: string, bytes: Buffer): Promise<void> {
  const dir = await git(root, ['rev-parse', '--git-dir'])
  const folder = join(resolve(root, dir.code === 0 ? dir.stdout.trim() : '.git'), 'orca-workspace-diff')
  // The hash keeps `a/b.txt` and `a_b.txt` from sharing one backup file.
  const tag = [...path].reduce((hash, ch) => (hash * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(36)
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, path.replace(/[^\w.-]+/g, '_').slice(-60) + '.' + tag + '.bak'), bytes)
}

/**
 * Undo the picked rows in one write: added lines come out, deleted lines go back where the
 * line that still follows them says they belong. Every touched row is checked against the
 * file on disk first, so a file the agent edited since the snapshot is refused, not mangled.
 */
async function revertRows(root: string, path: string, file: FileDiff, ids: string[]): Promise<WriteAnswer> {
  if (await inConflict(root)) return { error: 'conflict' }
  if (file.binary) return { error: 'binary' }
  // A deleted file has no lines to edit: restoring it whole is `diff.restore`'s job.
  if (file.status === 'D') return { error: 'file_deleted' }
  const full = resolve(root, path)
  const info = await stat(full).catch(() => null)
  if (!info?.isFile() || info.size > MAX_FILE_BYTES) return { error: 'file_changed' }
  const bytes = await readFile(full)
  if (bytes.includes(0)) return { error: 'binary' }
  const text = bytes.toString('utf8')
  // Keep the file's own line endings and end-of-file newline: git diff shows neither.
  const cr = text.includes('\r\n') ? '\r' : ''
  const body = text.split('\n')
  const finalNewline = body.length > 1 && body[body.length - 1] === ''
  if (finalNewline) body.pop()

  const rows = file.hunks.flatMap((hunk) => hunk.rows)
  let plan = planRevert(rows, ids, body, cr)
  // A line the view had to cut comes back from HEAD whole; a truncated line must never be written.
  if ('needsHead' in plan) {
    const out = await git(root, ['show', 'HEAD:' + path])
    const head = out.code === 0 ? out.stdout.split('\n') : []
    const whole = new Map(plan.needsHead.map((n: number) => [n, head[n - 1] ?? '']))
    plan = planRevert(rows, ids, body, cr, whole)
  }
  if ('error' in plan) return { error: plan.error }
  if (!('out' in plan)) return { error: 'stale' }

  await backup(root, path, bytes)
  const next = Buffer.from(plan.out.join('\n') + (finalNewline ? '\n' : ''), 'utf8')
  await writeFile(full, next)
  pushUndo({ file: full, bytes, wrote: next })
  return { ok: true, removed: plan.removed, restored: plan.restored }
}

/** Answers a request only if the panel is on the generation it loaded: after a reload every row
 *  it holds belongs to a snapshot the worker no longer has. One rule, one place. */
function onCache<In extends { gen: number }, Out>(payload: In, run: (payload: In) => Promise<Out>): Promise<Out | { stale: true }> {
  if (!isFresh(payload.gen)) return Promise.resolve({ stale: true })
  return run(payload)
}

/** The one staleness test: a handler that parses its own payload uses it directly. */
const isFresh = (gen: number | undefined): boolean => gen === state.cache.gen

/** The cached rows of one file: `null` once it stopped being changed (or the workspace moved). */
function cachedFile(root: string, path: string): FileDiff | null {
  return (state.cache.repos.get(root) ?? []).find((file) => file.path === path) ?? null
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('diff.load', async () => {
    try {
      return await snapshot(orca)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      orca.log(`workspace-diff: load failed: ${message}`)
      return { gen: 0, workspace: null, repos: [], truncated: false, error: message }
    }
  })

  // The agent of the focused workspace comes first; only then any other workspace's.
  const typingTarget = async () => {
    const context = await orca.host.call('workspace.readContext', {})
    const { workspaceId } = context || {}
    const inWorkspace = workspaceId ? await orca.host.call('agents.list', { workspaceId }) : { agents: [] }
    const anywhere = await orca.host.call('agents.list', {})
    return [...inWorkspace.agents, ...anywhere.agents]
      .filter((candidate) => candidate.terminalId)
      .sort((a, b) => b.stateStartedAt - a.stateStartedAt)[0]
  }

  orca.panels.handle('diff.selection', async ({ files, copy, draft }) => {
    const text = formatSelection(files)
    if (!text.trim()) return { text, sent: false, error: 'empty_selection' }
    // A chat prompt has to stay typeable; a whole large file would not.
    if (text.length > 60_000) return { text: '', sent: false, error: 'too_large' }
    // The panel's drag handle prefetches the block: neither terminal nor clipboard.
    if (draft) return { text, sent: false, canType: !!(await typingTarget()) }
    if (copy) return { text, sent: false, copied: await copyToSystemClipboard(text) }
    try {
      const agent = await typingTarget()
      // Orca's own chat input drafts are not plugin-reachable, and chat panes without a
      // terminal (pi chats) cannot be typed into at all, so the block goes to the clipboard.
      if (!agent || !agent.terminalId) {
        const copied = await copyToSystemClipboard(text)
        return copied ? { text, sent: false, copied: true } : { text, sent: false, error: 'no_agent_terminal' }
      }
      await orca.host.call('terminal.sendText', { terminalId: agent.terminalId, text, enter: false })
      return { text, sent: true, agent: agent.title || agent.agent || 'agent' }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      orca.log(`workspace-diff: selection send failed: ${message}`)
      return { text, sent: false, copied: await copyToSystemClipboard(text), error: message }
    }
  })

  // The file actions in a header: Orca owns the editor tabs, so it gets the absolute path.
  orca.panels.handle('diff.open', async ({ workspaceId, root, path }) => {
    if (!workspaceId || !root || !path) return { opened: false }
    // Orca's editor takes a path inside the workspace, not the absolute one the repository has.
    const inside = relative(state.root, join(root, path))
    // `..foo` at the workspace root is inside it: only a real parent step is outside.
    if (!state.root || isAbsolute(inside) || inside === '..' || inside.startsWith('..' + sep)) return { opened: false, error: 'outside_workspace' }
    try {
      await orca.host.call('editor.open', { workspaceId, path: inside })
      return { opened: true }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      orca.log(`workspace-diff: open failed: ${message}`)
      return { opened: false, error: message }
    }
  })

  orca.panels.handle('diff.file', (payload) =>
    onCache(payload, async ({ root, path, ws }) => {
      const cached = cachedFile(root, path)
      if (!cached) return { error: 'file_changed' }
      if (ws === false) {
        const args = ['diff', 'HEAD', '--no-color', '--no-ext-diff', '-w', '--', path]
        const out = await git(root, args)
        // An empty -w output means the change was whitespace-only, not "file gone": only an
        // untracked file (no git diff at all) falls back to the cached rows.
        if (out.code === 0) {
          const fresh = parseDiff(out.stdout).find((f) => f.path === path || f.oldPath === path)
          if (fresh) {
            await decorateFile(fresh)
            return bounded(fresh, root, path)
          }
          const known = (await git(root, ['status', '--porcelain', '-z', '--', path])).stdout
          if (!known.startsWith('??') && known.length > 0) {
            return bounded({ ...cached, hunks: [], additions: 0, deletions: 0 }, root, path)
          }
        }
      }
      await decorateFile(cached)
      return bounded(cached, root, path)
    })
  )

  // ⌘F over the rows the worker already parsed: the panel gets where a match is, so it can
  // build just the row a jump lands on instead of every row of every file.
  orca.panels.handle('diff.search', async (payload) => {
    const { gen, q } = (payload ?? {}) as { gen?: number; q?: string }
    if (!isFresh(gen)) return { stale: true }
    const needle = String(q ?? '').trim().toLowerCase()
    if (!needle) return { total: 0, files: 0, hits: [] }
    const hits: { root: string; path: string; hunk: number; row: number; id: string }[] = []
    const matched = new Set<string>()
    let total = 0
    for (const [root, files] of state.cache.repos) {
      for (const file of files) {
        if (file.binary) continue
        file.hunks.forEach((hunk, hi) => {
          hunk.rows.forEach((row, ri) => {
            const texts = row.left && row.right && row.left.text === row.right.text
              ? [row.left.text]
              : [row.left?.text ?? '', row.right?.text ?? '']
            let seen = 0
            for (const text of texts) {
              const low = text.toLowerCase()
              for (let at = low.indexOf(needle); at >= 0; at = low.indexOf(needle, at + needle.length)) seen++
            }
            if (!seen) return
            total += seen
            matched.add(root + '\u0000' + file.path)
            if (hits.length < 500) {
              hits.push({ root, path: file.path, hunk: hi, row: ri, id: (row.left ? row.left.n : '') + '-' + (row.right ? row.right.n : '') })
            }
          })
        })
      }
    }
    // The file count is over every match; `hits` stops at 500 so the jump list stays small.
    return { total, files: matched.size, hits, capped: total > hits.length }
  })

  orca.panels.handle('diff.context', (payload) =>
    onCache(payload, async ({ root, path, from, count, side }) => {
      const cached = cachedFile(root, path)
      if (!cached || cached.binary) return { error: 'file_changed' }
      const start = Math.max(1, from)
      const take = Math.min(Math.max(1, count), 2000)
      const split = (text: string) => {
        const lines = text.split('\n')
        if (lines.length && lines[lines.length - 1] === '') lines.pop()
        return lines.slice(start - 1, start - 1 + take)
      }
      try {
        if (side === 'old') {
          const out = await git(root, ['show', 'HEAD:' + path])
          if (out.code !== 0) return { lines: [] }
          return { lines: split(out.stdout) }
        }
        const full = resolve(root, path)
        const info = await stat(full)
        if (!info.isFile() || info.size > MAX_FILE_BYTES) return { error: 'binary' }
        const bytes = await readFile(full)
        if (bytes.includes(0)) return { error: 'binary' }
        return { lines: split(bytes.toString('utf8')) }
      } catch {
        return { error: 'file_changed' }
      }
    })
  )

  // One blame at a time is fast even on big repos; the cache keeps re-hovers free.
  orca.panels.handle('diff.blame', (payload) =>
    onCache(payload, async ({ root, path, side, line }) => {
      const key = root + '\u0000' + path + '\u0000' + side + line
      const hit = state.blame.get(key)
      if (hit) return hit
      const args = ['blame', '--porcelain', '-L', `${line},${line}`]
      if (side === 'old') args.push('HEAD') // a deleted line only exists in HEAD
      args.push('--', path)
      const out = await git(root, args, 200_000)
      const answer = parseBlame(out)
      if (state.blame.size >= 4096) state.blame.clear()
      state.blame.set(key, answer)
      return answer
    })
  )

  orca.panels.handle('diff.history', (payload) =>
    onCache(payload, async ({ root, path }) => {
      const out = await git(
        root,
        ['log', '-n', '80', '--follow', '--date-order', '--pretty=format:%H%x00%an%x00%at%x00%s', '--', path],
        400_000
      )
      if (out.code !== 0) return { error: 'no_history' }
      const commits: { h: string; a: string; t: number; s: string }[] = []
      for (const entry of out.stdout.split('\n')) {
        const [h, a, t, s] = entry.split('\u0000')
        if (h) commits.push({ h, a: a || '', t: Number(t) || 0, s: s || '' })
      }
      return { commits }
    })
  )

  // GitLens's stash list: `git stash list` refs, each with the file summaries of its diff.
  orca.panels.handle('diff.stashes', (payload) =>
    onCache(payload, async ({ root }) => {
      // `git stash list` mangles custom formats; `git log -g refs/stash` is the same walk.
      const out = await git(root, ['log', '-g', '-n', '80', 'refs/stash', '--pretty=format:%gd%x00%s%x00%ct'], 400_000)
      if (out.code !== 0) return { error: 'no_stashes' }
      const stashes: StashAnswer['stashes'] = []
      for (const entry of out.stdout.split('\n')) {
        const [ref, message, when] = entry.split('\u0000')
        if (!ref) continue
        stashes.push({ ref, message: message || ref, when: Number(when) || 0, files: [] })
      }
      // `--name-status` says which kind of change each file is; numstat (same order) has the counts.
      // -z gives NUL-separated, unquoted paths: C-style octal escapes would mangle non-ASCII
      // names (and the escaped path would not even match a file when passed back to git).
      // The stash walks run in parallel; stashes are few but each costs two git calls.
      await Promise.all(stashes.map(async (stash) => {
        const names = await git(root, ['stash', 'show', '--name-status', '--format=', '-z', stash.ref], 400_000)
        const nums = await git(root, ['stash', 'show', '--numstat', '--format=', '-z', stash.ref], 400_000)
        if (names.code !== 0 || nums.code !== 0) return
        const counts = new Map<string, { additions: number; deletions: number }>()
        // -z numstat: "add\tdel\tpath" or, for a rename, "add\tdel\t" followed by old and new.
        const stat = nums.stdout.split('\0')
        for (let i = 0; i < stat.length; i++) {
          const [add, del, path] = stat[i].split('\t')
          const counts1 = { additions: Number(add) || 0, deletions: Number(del) || 0 }
          if (path) {
            counts.set(path, counts1)
          } else if (add !== undefined && del !== undefined) {
            const renamed = stat[i + 2]
            if (renamed) counts.set(renamed, counts1)
            i += 2
          }
        }
        const recs = names.stdout.split('\0')
        for (let i = 0; i < recs.length; ) {
          const code = recs[i]
          const path = recs[i + 1]
          if (!code || !path) break
          // A rename or copy is status NUL old NUL new: the file opens under its new name, as one
          // modified file — a stash list has no rename badge of its own.
          if (code.startsWith('R') || code.startsWith('C')) {
            const renamed = recs[i + 2] || path
            const rename1 = counts.get(renamed) ?? counts.get(path) ?? { additions: 0, deletions: 0 }
            stash.files.push({ path: renamed, status: 'M', ...rename1 })
            i += 3
            continue
          }
          const status: FileDiff['status'] = code === 'A' ? 'A' : code === 'D' ? 'D' : 'M'
          stash.files.push({ path, status, ...(counts.get(path) ?? { additions: 0, deletions:0 }) })
          i += 2
        }
      }))
      return { stashes }
    })
  )

  // One stash's version of one file: a two-sided diff against the stash's base commit.
  orca.panels.handle('diff.stash', (payload) =>
    onCache(payload, async ({ root, path, ref }) => {
      if (!/^[0-9a-zA-Z]{1,40}(\^[0-9]+)?$|^stash@\{[0-9]+\}$/.test(ref)) return { error: 'no_stash' }
      const out = await git(root, ['diff', '--no-color', '--no-ext-diff', '-U3', ref + '^', ref, '--', path])
      if (out.code !== 0) return { error: 'no_stash' }
      const file = parseDiff(out.stdout).find((f) => f.path === path || f.oldPath === path)
      if (!file) return { error: 'file_changed' }
      await decorateFile(file)
      return bounded(file, root, path, false)
    })
  )

  // A header action the frame cannot do itself: the sandbox blocks clipboard writes there.
  orca.panels.handle('diff.copy', async ({ text }) => {
    if (typeof text !== 'string' || !text.trim()) return { copied: false, error: 'empty_selection' }
    if (text.length > MAX_ANSWER_CHARS) return { copied: false, error: 'too_large' }
    return { copied: await copyToSystemClipboard(text) }
  })

  // GitLens's `Restore Changes`: the whole file back to one revision, worktree only — the
  // index keeps whatever the reader staged, exactly like VS Code's restore.
  orca.panels.handle('diff.restore', (payload) =>
    onCache(payload, async ({ root, path, ref }) => {
      if (await inConflict(root)) return { error: 'conflict' }
      const target = (ref ?? '').trim() || 'HEAD'
      if (target.startsWith('-') || !/^[A-Za-z0-9._/~^@{}-]{1,200}$/.test(target)) return { error: 'no_ref' }
      if ((await git(root, ['rev-parse', '--verify', '--quiet', target + '^{commit}'])).code !== 0) return { error: 'no_ref' }
      const full = resolve(root, path)
      const before = await readFile(full).catch(() => null)
      if (before) await backup(root, path, before)
      const out = await git(root, ['restore', '--source=' + target, '--worktree', '--', path])
      // An untracked path is not in any revision: git says so, and nothing was written.
      if (out.code !== 0) return { error: 'restore_failed' }
      // Even when there was no file to back up (a deleted path being restored) the write is
      // undoable — as a removal — or the bar would offer an older, unrelated undo instead.
      pushUndo({ file: full, bytes: before, wrote: await readFile(full).catch(() => null) })
      return { ok: true }
    })
  )

  orca.panels.handle('diff.revert', (payload) =>
    onCache(payload, async ({ root, path, ids }) => {
      const cached = cachedFile(root, path)
      if (!cached) return { error: 'file_changed' }
      if (!Array.isArray(ids) || !ids.length) return { error: 'nothing' }
      return revertRows(root, path, cached, ids)
    })
  )

  orca.panels.handle('diff.undo', async () => {
    const last = state.undo[state.undo.length - 1]
    if (!last) return { ok: false }
    const current = await readFile(last.file).catch(() => null)
    // The agent wrote the file after ours: the old bytes would drop that edit, and the step
    // is worth nothing any more, so it goes.
    const untouched = last.wrote ? !!current && current.equals(last.wrote) : !current
    if (!untouched) {
      state.undo.pop()
      return { ok: false, error: 'stale', remaining: state.undo.length }
    }
    state.undo.pop()
    if (last.bytes) await writeFile(last.file, last.bytes)
    else await rm(last.file, { force: true })
    return { ok: true, file: last.file, remaining: state.undo.length }
  })

  orca.panels.handle('diff.commit', (payload) =>
    onCache(payload, async ({ root, path, hash }) => {
      if (!/^[0-9a-f]{4,40}$/.test(hash)) return { error: 'no_commit' }
      const out = await git(root, ['show', '--format=', '--no-color', '--no-ext-diff', '-U3', hash, '--', path])
      if (out.code !== 0) return { error: 'no_commit' }
      // A merge commit has no single two-sided diff; git prints a combined "@@@" diff instead.
      if (out.stdout.startsWith('@@@') || out.stdout.includes('\n@@@')) return { error: 'merge_commit' }
      const file = parseDiff(out.stdout).find((f) => f.path === path || f.oldPath === path)
      if (!file) return { error: 'file_changed' }
      await decorateFile(file)
      return bounded(file, root, path, false)
    })
  )
}
