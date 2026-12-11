// The panel's pure helpers, driven without a browser. The DOM-facing script (src/panel/main.js)
// needs the frame and belongs to the CDP harness; everything that can be decided from values
// alone lives in modules beside it and is tested here.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gapBefore, gluedToPrev, hunkHeader } from './panel/gaps.ts'
import { ERRORS, FK, errorText, rowId } from './panel/keys.ts'
import { statBlocks, summaryText } from './panel/stats.ts'
import { createAnswers } from './panel/answers.ts'
import { createFold } from './panel/fold.ts'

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

test('an answer is fetched once, cached once, and a later want for it does nothing', async () => {
  const calls: string[] = []
  let width = 2
  const answers = createAnswers<string>({
    load: async (job) => {
      calls.push(job.key)
      return 'body:' + job.key
    },
    onFill: () => {},
    onFail: () => {},
    onIdle: () => {},
    width: () => width
  })
  answers.want({ key: 'a' })
  answers.want({ key: 'a' })
  answers.want({ key: 'b' })
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(calls.sort(), ['a', 'b'])
  assert.equal(answers.get('a'), 'body:a')
  // Cached: asking again must not queue a third fetch.
  answers.want({ key: 'a' })
  assert.equal(answers.idle(), true)
})

test('a reset drops the queue and every answer still in flight', async () => {
  const fills: string[] = []
  const release: Array<() => void> = []
  const answers = createAnswers<string>({
    load: (job) =>
      new Promise<string>((resolve) => release.push(() => resolve('body:' + job.key))),
    onFill: (job) => fills.push(job.key),
    onFail: () => {},
    onIdle: () => {},
    width: () => 4
  })
  answers.want({ key: 'a' })
  answers.want({ key: 'b' })
  answers.reset()
  // The old jobs land now: their answers belong to a page that no longer exists.
  for (const done of release) done()
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(fills, [])
  assert.equal(answers.get('a'), undefined)
})

test('the window widens mid-drain without re-fetching what already landed', async () => {
  const calls: string[] = []
  let width = 1
  const answers = createAnswers<number>({
    load: async (job) => {
      calls.push(job.key)
      return calls.length
    },
    onFill: () => {},
    onFail: () => {},
    onIdle: () => {},
    width: () => width
  })
  for (const key of ['a', 'b', 'c', 'd']) answers.want({ key })
  await Promise.resolve()
  await Promise.resolve()
  // One at a time, so the queue is still backed up when the search field opens.
  assert.ok(calls.length <= 2)
  width = 6
  answers.kick()
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(calls.sort(), ['a', 'b', 'c', 'd'])
  // Widening re-pumps the queue; it must never re-run a job it already started.
  assert.equal(new Set(calls).size, calls.length)
})

test('a refresh re-runs only the jobs it keeps, and keeps their rows until the new ones land', async () => {
  const calls: string[] = []
  const answers = createAnswers<string>({
    load: async (job) => {
      calls.push(job.key + ':' + calls.length)
      return job.key
    },
    onFill: () => {},
    onFail: () => {},
    onIdle: () => {},
    width: () => 6
  })
  answers.want({ key: 'worktree' })
  answers.want({ key: 'commit\u0001abc' })
  await Promise.resolve()
  await Promise.resolve()
  calls.length = 0
  answers.refresh((key) => !key.includes('\u0001'))
  assert.equal(answers.get('worktree'), 'worktree') // still there while the new answer is coming
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(calls.map((c) => c.split(':')[0]), ['worktree'])
})

test('a failing job says so without becoming an answer', async () => {
  const failed: string[] = []
  const answers = createAnswers<string>({
    load: async () => {
      throw new Error('boom')
    },
    onFill: () => {},
    onFail: (job) => failed.push(job.key),
    onIdle: () => {},
    width: () => 2
  })
  answers.want({ key: 'a' })
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(failed, ['a'])
  assert.equal(answers.get('a'), undefined)
  assert.equal(answers.idle(), true)
})

/** The two things a fold touches: the section's class and its header's aria-expanded. */
function foldedSection(key: string) {
  const classes = new Set<string>()
  const aria: string[] = []
  return {
    dataset: { key },
    classList: { toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)) },
    querySelector: (sel: string) =>
      sel === '.fhead' ? { setAttribute: (_name: string, value: string) => aria.push(value) } : null,
    closed: () => classes.has('collapsed'),
    aria
  }
}

test('one store answers whether a file is open, and the class follows it', () => {
  let changed = 0
  const fold = createFold(() => changed++)
  const a = foldedSection('/repo:src/a.ts')
  assert.equal(fold.isOpen(a), true)
  fold.set(a, true, true)
  assert.equal(fold.isOpen(a), false)
  assert.equal(a.closed(), true)
  assert.equal(a.aria.at(-1), 'false')
  fold.set(a, false, true)
  assert.equal(fold.isOpen(a), true)
  assert.equal(a.aria.at(-1), 'true')
  // The reader's fold wins from now on, however the auto-fold calls it later.
  assert.equal(fold.byHand('/repo:src/a.ts'), true)
  fold.set(a, true)
  assert.equal(fold.byHand('/repo:src/a.ts'), true)
  assert.equal(changed, 3)
})

test('a rebuilt section arrives as the reader left it, or folded when it is read', () => {
  const fold = createFold()
  const handFolded = foldedSection('k1')
  const autoFolded = foldedSection('k2')
  const untouched = foldedSection('k3')
  fold.set(handFolded, true, true)
  // Viewed folds a file nobody folded by hand; the mark remembers it without claiming a hand.
  fold.set(autoFolded, true)
  assert.equal(fold.byHand('k2'), false)

  const again1 = foldedSection('k1')
  const again2 = foldedSection('k2')
  fold.restore(again1, false)
  fold.restore(again2, true)
  assert.equal(again1.closed(), true)
  assert.equal(again1.aria.at(-1), 'false')
  assert.equal(again2.closed(), true)
  fold.restore(untouched, false)
  assert.equal(untouched.closed(), false)
  fold.restore(untouched, true)
  assert.equal(untouched.closed(), true)
})

test('a file that left the diff loses its fold and comes back open', () => {
  const fold = createFold()
  const gone = foldedSection('gone')
  const kept = foldedSection('kept')
  fold.set(gone, true, true)
  fold.set(kept, true, true)
  fold.prune(new Set(['kept']))
  assert.equal(fold.isOpen(kept), false)
  assert.equal(fold.byHand('kept'), true)
  const back = foldedSection('gone')
  fold.restore(back, false)
  assert.equal(back.closed(), false)
})
