// The only writes this plugin makes: one file's picked rows back to HEAD, a whole file back to a
// revision, and the one undo step that puts either back. Everything else in the worker reads.
//
// The undo stack, the backup under .git and the drift gates live here together because they are
// one mechanism: a write that never reaches the stack, or a gate that forgets the file it wrote,
// is how the earlier bugs happened (0.24.3 put a restored file outside the stack).
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { FileDiff } from './diff'
import { planRevert } from './revert'

export type WriteAnswer = { stale?: boolean; ok?: boolean; error?: string; removed?: number; restored?: number }
export type UndoAnswer = { ok: boolean; file?: string; remaining?: number; error?: string }

/** The bytes a write replaced, newest last. `null` means the write created the file. */
type Entry = { root: string; file: string; bytes: Buffer | null; wrote: Buffer | null }

type Git = (cwd: string, args: string[]) => Promise<{ code: number; stdout: string }>

// Bounded: a long review session must not hold every replaced byte of it.
const MAX_UNDO = 20

/** A merge, rebase or cherry-pick in flight owns the index: a hand edit would confuse it. */
async function inConflict(git: Git, root: string): Promise<boolean> {
  for (const marker of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'rebase-merge', 'rebase-apply']) {
    const out = await git(root, ['rev-parse', '--git-path', marker])
    if (out.code !== 0) continue
    if (await stat(resolve(root, out.stdout.trim())).catch(() => null)) return true
  }
  return false
}

/** Keeps the replaced bytes under .git, so a wrong write is one copy away from undone. */
async function backup(git: Git, root: string, path: string, bytes: Buffer): Promise<void> {
  const dir = await git(root, ['rev-parse', '--git-dir'])
  const folder = join(resolve(root, dir.code === 0 ? dir.stdout.trim() : '.git'), 'orca-workspace-diff')
  // The hash keeps `a/b.txt` and `a_b.txt` from sharing one backup file.
  const tag = [...path].reduce((hash, ch) => (hash * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(36)
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, path.replace(/[^\w.-]+/g, '_').slice(-60) + '.' + tag + '.bak'), bytes)
}

/**
 * The writes, plus the one undo step they keep in reach. `maxBytes` is the same size cap the
 * reader uses: a file too big to show is too big to rewrite from what the panel saw.
 */
export function createWrites(git: Git, maxBytes: number) {
  const undo: Entry[] = []
  const pushUndo = (entry: Entry): void => {
    undo.push(entry)
    if (undo.length > MAX_UNDO) undo.shift()
  }

  /**
   * Undo the picked rows in one write: added lines come out, deleted lines go back where the
   * line that still follows them says they belong. Every touched row is checked against the
   * file on disk first, so a file the agent edited since the snapshot is refused, not mangled.
   */
  async function revert(root: string, path: string, file: FileDiff, ids: string[]): Promise<WriteAnswer> {
    if (await inConflict(git, root)) return { error: 'conflict' }
    if (file.binary) return { error: 'binary' }
    // A deleted file has no lines to edit: restoring it whole is `restore`'s job.
    if (file.status === 'D') return { error: 'file_deleted' }
    const full = resolve(root, path)
    const info = await stat(full).catch(() => null)
    if (!info?.isFile() || info.size > maxBytes) return { error: 'file_changed' }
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

    await backup(git, root, path, bytes)
    const next = Buffer.from(plan.out.join('\n') + (finalNewline ? '\n' : ''), 'utf8')
    await writeFile(full, next)
    pushUndo({ root, file: full, bytes, wrote: next })
    return { ok: true, removed: plan.removed, restored: plan.restored }
  }

  /**
   * GitLens's `Restore Changes`: the whole file back to one revision, worktree only — the index
   * keeps whatever the reader staged, exactly like VS Code's restore.
   */
  async function restore(root: string, path: string, ref?: string): Promise<WriteAnswer> {
    if (await inConflict(git, root)) return { error: 'conflict' }
    const target = (ref ?? '').trim() || 'HEAD'
    if (target.startsWith('-') || !/^[A-Za-z0-9._/~^@{}-]{1,200}$/.test(target)) return { error: 'no_ref' }
    if ((await git(root, ['rev-parse', '--verify', '--quiet', target + '^{commit}'])).code !== 0) return { error: 'no_ref' }
    const full = resolve(root, path)
    const before = await readFile(full).catch(() => null)
    if (before) await backup(git, root, path, before)
    const out = await git(root, ['restore', '--source=' + target, '--worktree', '--', path])
    // An untracked path is not in any revision: git says so, and nothing was written.
    if (out.code !== 0) return { error: 'restore_failed' }
    // Even when there was no file to back up (a deleted path being restored) the write is
    // undoable — as a removal — or the bar would offer an older, unrelated undo instead.
    pushUndo({ root, file: full, bytes: before, wrote: await readFile(full).catch(() => null) })
    return { ok: true }
  }

  /** One step back. A file that moved on since is left alone, and its step is dropped. */
  async function undoOne(): Promise<UndoAnswer> {
    const last = undo[undo.length - 1]
    if (!last) return { ok: false }
    // The gate that guards a write guards its undo too: mid-merge the tree is git's to finish.
    if (await inConflict(git, last.root)) return { ok: false, error: 'conflict', remaining: undo.length }
    const current = await readFile(last.file).catch(() => null)
    // The agent wrote the file after ours: the old bytes would drop that edit, and the step
    // is worth nothing any more, so it goes.
    const untouched = last.wrote ? !!current && current.equals(last.wrote) : !current
    if (!untouched) {
      undo.pop()
      return { ok: false, error: 'stale', remaining: undo.length }
    }
    undo.pop()
    if (last.bytes) await writeFile(last.file, last.bytes)
    else await rm(last.file, { force: true })
    return { ok: true, file: last.file, remaining: undo.length }
  }

  return { revert, restore, undo: undoOne }
}
