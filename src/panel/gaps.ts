// The gap between hunks, as arithmetic: which lines are missing above a hunk, whether the
// hunk still deserves its `@@` row, and what its header says once rows were spliced in.
// Three invariants that broke once each and are cheaper to pin here than in a screenshot test
// (src/panel.test.ts); src/panel/main.js only does the DOM around them.

type Row = { left?: { n: number }; right?: { n: number } }

/**
 * A hunk that continues the lines right above it is not its own hunk: GitHub drops the `@@`
 * row there, and git does the same once -U grows enough to merge hunks. A hunk at the very
 * top of the file keeps its header even though nothing precedes it.
 */
export function gluedToPrev(first: Row | undefined, prevOld: number, prevNew: number): boolean {
  if (!first) return false
  const continues = [first.left, first.right].every((side, i) => !side || side.n === (i ? prevNew : prevOld) + 1)
  return continues && ((first.left ? prevOld : 0) > 0 || (first.right ? prevNew : 0) > 0)
}

/** Lines skipped between the last rendered row and this hunk's first row: 0 means no band. */
export function gapBefore(first: Row | undefined, prevOld: number, prevNew: number): number {
  if (!first) return 0
  const gaps = [first.left ? first.left.n - prevOld - 1 : -1, first.right ? first.right.n - prevNew - 1 : -1]
  const gap = gaps.filter((n) => n >= 0).reduce((a, b) => Math.min(a, b), Infinity)
  return Number.isFinite(gap) ? gap : 0
}

/** A grown hunk owns more rows than git reported, so the counts come from the rows. */
export function hunkHeader(header: string, rows: Row[]): string {
  const first = rows[0]
  if (!first?.left || !first?.right) return header
  const oldCount = rows.filter((row) => row.left).length
  const newCount = rows.filter((row) => row.right).length
  return `@@ -${first.left.n},${oldCount} +${first.right.n},${newCount} @@`
}
