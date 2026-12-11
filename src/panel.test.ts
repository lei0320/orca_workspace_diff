// The panel's pure helpers, driven without a browser. The DOM-facing script (src/panel/main.js)
// needs the frame and belongs to the CDP harness; everything that can be decided from values
// alone lives in modules beside it and is tested here.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gapBefore, gluedToPrev, hunkHeader } from './panel/gaps.ts'
import { ERRORS, FK, errorText, rowId } from './panel/keys.ts'
import { statBlocks, summaryText } from './panel/stats.ts'

test('row keys name their view, and a commit or stash key never reads as a worktree key', () => {
  const wt = FK.worktree('/repo', 'src/a.ts')
  assert.equal(FK.other(wt), false)
  assert.equal(FK.base(wt), wt)
  const commit = FK.commit(wt, 'abc1234')
  assert.equal(FK.other(commit), true)
  assert.equal(FK.base(commit), wt)
  const stash = FK.stash('/repo', 'stash@{1}', 'src/a.ts')
  assert.equal(FK.other(stash), true)
  assert.equal(FK.base(stash), '/repo')
  // shortcut: a path holding \u0001 is read as a commit/stash view — git cannot normally
  // create such a name, and sorting this out needs the keys to carry their kind, not a sniff.
  assert.equal(FK.other(FK.worktree('/repo', 'we\u0000ird\u0001name.ts')), true)
})

test('a row id survives a one-sided row', () => {
  assert.equal(rowId({ left: { n: 4 }, right: { n: 4 } }), '4-4')
  assert.equal(rowId({ right: { n: 9 } }), '-9')
  assert.equal(rowId({ left: { n: 9 } }), '9-')
})

test('every error code has text in both languages, and an unknown code passes through', () => {
  for (const [code, pair] of Object.entries(ERRORS)) {
    assert.equal(pair.length, 2, code)
    assert.ok(pair[0] && pair[1], code)
    assert.equal(errorText(code, true), pair[0])
    assert.equal(errorText(code, false), pair[1])
  }
  assert.equal(errorText('fatal: not a git repository', true), 'fatal: not a git repository')
  assert.equal(errorText(undefined, true), undefined)
})

test('a deletion-only file gets no green block, and a small edit still gets one', () => {
  assert.deepEqual(statBlocks(0, 12), ['d', 'd', 'd', 'd', 'd'])
  assert.deepEqual(statBlocks(12, 0), ['a', 'a', 'a', 'a', 'a'])
  assert.deepEqual(statBlocks(1, 19), ['a', 'd', 'd', 'd', 'd'])
  assert.deepEqual(statBlocks(0, 0), ['', '', '', '', ''])
  // A file so small that rounding would round it away keeps its single green block.
  assert.deepEqual(statBlocks(1, 400), ['a', 'd', 'd', 'd', 'd'])
})

test('the summary line stays in one language and says how many of all files show', () => {
  const zh = { one: ' 个文件有变更', many: ' 个文件有变更', ofAll: (all: number) => `（共 ${all} 个文件）` }
  const en = { one: ' file changed', many: ' files changed', ofAll: (all: number) => (all === 1 ? ' of 1 file' : ` of ${all} files`) }
  assert.equal(summaryText(3, 12, 10, 2, zh), '3 个文件有变更（共 12 个文件） · +10 −2')
  assert.equal(summaryText(12, 12, 10, 2, zh), '12 个文件有变更 · +10 −2')
  assert.equal(summaryText(1, 1, 1, 0, en), '1 file changed · +1 −0')
  assert.equal(summaryText(3, 12, 10, 2, en), '3 files changed of 12 files · +10 −2')
})

test('a gap band measures the skipped lines, and never asks for an infinite one', () => {
  // Nothing rendered yet, first hunk at line 1: no band above it.
  assert.equal(gapBefore({ left: { n: 1 }, right: { n: 1 } }, 0, 0), 0)
  // Hunk starting at line 41 after line 10: 30 lines are missing.
  assert.equal(gapBefore({ left: { n: 41 }, right: { n: 41 } }, 10, 10), 30)
  // The old side is shorter (lines were added): the new side decides.
  assert.equal(gapBefore({ left: { n: 21 }, right: { n: 31 } }, 10, 20), 10)
  // A row with neither side has nothing to measure.
  assert.equal(gapBefore({}, 10, 10), 0)
  assert.equal(gapBefore(undefined, 10, 10), 0)
})

test('a hunk that continues the lines above loses its @@ header, one at the top keeps it', () => {
  const cont = { left: { n: 11 }, right: { n: 11 } }
  const jump = { left: { n: 41 }, right: { n: 41 } }
  assert.equal(gluedToPrev(cont, 10, 10), true)
  assert.equal(gluedToPrev(jump, 10, 10), false)
  // Starting at line 1 with nothing above is still its own hunk.
  assert.equal(gluedToPrev({ left: { n: 1 }, right: { n: 1 } }, 0, 0), false)
  // One side continues and the other has no row: still glued.
  assert.equal(gluedToPrev({ right: { n: 11 } }, 10, 10), true)
  assert.equal(gluedToPrev({ right: { n: 41 } }, 10, 10), false)
  assert.equal(gluedToPrev(undefined, 10, 10), false)
})

test('a grown hunk recounts its own rows instead of trusting git', () => {
  const rows = [
    { left: { n: 5 }, right: { n: 5 } },
    { left: { n: 6 } },
    { right: { n: 6 } },
    { left: { n: 7 }, right: { n: 7 } }
  ]
  assert.equal(hunkHeader('@@ -1,1 +1,1 @@ was here', rows), '@@ -5,3 +5,3 @@')
  // A hunk missing a side keeps whatever git said.
  assert.equal(hunkHeader('@@ -1,1 +1,1 @@', [{ right: { n: 3 } }]), '@@ -1,1 +1,1 @@')
  assert.equal(hunkHeader('@@ -1,1 +1,1 @@', []), '@@ -1,1 +1,1 @@')
})
