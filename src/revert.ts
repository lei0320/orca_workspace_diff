// What reverting picked rows does to a file's lines — pure, so the drift rules are testable
// without a repository. src/worker.ts does the reading, the backup and the write.
import { cellCut, cellMatches, rowId, type Row } from './diff'

export type RevertPlan =
  | {
      out: string[]
      insert: Map<number, string[]>
      drop: Set<number>
      removed: number
      restored: number
    }
  | { error: 'stale' | 'nothing' }
  | { needsHead: number[] }

/**
 * Rows + the file's lines in -> the file's lines out. `whole` supplies the full text of a
 * deleted line the view had to cut; without it a plan that needs one returns `needsHead`.
 */
export function planRevert(
  rows: Row[],
  ids: string[],
  body: string[],
  cr: string,
  whole?: Map<number, string>
): RevertPlan {
  const want = new Set(ids)
  const drop = new Set<number>()
  const put = new Map<number, string[]>()
  const needsHead: number[] = []
  let removed = 0

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    if (!want.has(rowId(row))) continue
    if (row.right?.kind === 'add') {
      const at = row.right.n - 1
      if (!cellMatches((body[at] ?? '').replace(/\r$/, ''), row.right.text)) return { error: 'stale' }
      drop.add(at)
      removed++
    }
    // A paired del+add row is one pick: the deleted line replaces the added one in place.
    if (row.left?.kind === 'del') {
      let at = body.length
      let expect: string | null = null
      for (let j = i + 1; j < rows.length; j++) {
        const right = rows[j].right
        if (!right) continue
        at = right.n - 1
        expect = right.text
        break
      }
      // The line that still follows the gap is the drift gate for a line coming back.
      if (expect !== null && !cellMatches((body[at] ?? '\u0000').replace(/\r$/, ''), expect)) return { error: 'stale' }
      let text = row.left.text
      if (cellCut(text)) {
        const full = whole?.get(row.left.n)
        if (full == null) {
          needsHead.push(row.left.n)
          continue
        }
        text = full.replace(/\r$/, '')
      }
      put.set(at, [...(put.get(at) ?? []), text + cr])
    }
  }
  if (needsHead.length) return { needsHead }
  if (!drop.size && !put.size) return { error: 'nothing' }

  const out: string[] = []
  let restored = 0
  for (let i = 0; i <= body.length; i++) {
    const back = put.get(i)
    if (back) {
      out.push(...back)
      restored += back.length
    }
    if (i < body.length && !drop.has(i)) out.push(body[i])
  }
  return { out, insert: put, drop, removed, restored }
}
