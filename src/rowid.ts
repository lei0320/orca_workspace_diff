// A row's identity inside its file: stable across re-renders and layout switches, and the key
// selection, the revert gate and the panel's picks all agree on. Its own module because the
// worker's parser (src/diff.ts) and the panel (src/panel/keys.ts) both need it, and the panel
// must not pull the parser's vendored word-diff bundle just to name a row.

type Row = { left?: { n: number } | null; right?: { n: number } | null }

export function rowId(row: Row): string {
  return (row.left ? row.left.n : '') + '-' + (row.right ? row.right.n : '')
}
