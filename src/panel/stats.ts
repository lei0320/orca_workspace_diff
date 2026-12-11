// Two strings the panel got wrong by rounding by hand: the five-block diffstat and the
// "12 files changed · +34 −5" summary line. Pure, so node can pin both (src/panel.test.ts).

/** GitHub's five-block diffstat: 'a' additions, 'd' deletions, '' nothing to show. */
export function statBlocks(add: number, del: number): ('a' | 'd' | '')[] {
  const total = add + del
  // A pure deletion gets no green block: the old floor of one painted a green block anyway.
  const green = total ? Math.min(5, Math.max(add ? 1 : 0, Math.round((add / total) * 5))) : 0
  const blocks: ('a' | 'd' | '')[] = []
  for (let i = 0; i < green; i++) blocks.push('a')
  for (let i = green; i < 5; i++) blocks.push(total ? 'd' : '')
  return blocks
}

/** The whole line is one language: a filter must not stitch "3 files" onto "of 12". */
export function summaryText(
  files: number,
  all: number,
  adds: number,
  dels: number,
  words: { one: string; many: string; ofAll: (all: number) => string }
): string {
  const shown = files + (files === 1 ? words.one : words.many)
  const ofAll = files < all ? words.ofAll(all) : ''
  return shown + ofAll + ' · +' + adds + ' −' + dels
}
