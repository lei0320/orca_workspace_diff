// The write path on its own: no Orca worker, no panel, just a temp directory and a fake git.
// This is the seam the architecture review asked for — the mechanism that can lose data is
// testable without the app around it.
import { assert, test } from 'orca/testing'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseDiff } from './diff'
import { createWrites } from './writes'

const DIFF = `diff --git a/a.ts b/a.ts
--- a/a.ts
+++ b/a.ts
@@ -1,2 +1,3 @@
 one
-two
+three
+four
`

/** Enough git for the write path: no conflict markers, a .git dir, and HEAD's text. */
const fakeGit = (head: Record<string, string> = {}) =>
  async (_cwd: string, args: string[]) => {
    if (args[0] === 'rev-parse' && args[1] === '--git-path') return { code: 1, stdout: '' }
    if (args[0] === 'rev-parse' && args[1] === '--git-dir') return { code: 0, stdout: '.git' }
    if (args[0] === 'rev-parse' && args[1] === '--verify') return { code: 0, stdout: 'commit\n' }
    if (args[0] === 'show') return { code: 0, stdout: head[args[1].slice('HEAD:'.length)] ?? '' }
    if (args[0] === 'restore') return { code: 1, stdout: '' }
    return { code: 1, stdout: '' }
  }

async function dir(text: string): Promise<{ root: string; full: string }> {
  const root = await mkdtemp(join(tmpdir(), 'wd-writes-'))
  const full = join(root, 'a.ts')
  await writeFile(full, text)
  return { root, full }
}

test('a picked change goes back to HEAD text, and undo returns the write', async () => {
  const { root, full } = await dir('one\nthree\nfour\n')
  const writes = createWrites(fakeGit(), 512_000)
  const [file] = parseDiff(DIFF)
  // 2-2 is the paired del+add row (put "two" back where "three" is), -3 the lone added "four".
  const answer = await writes.revert(root, 'a.ts', file, ['2-2', '-3'])
  assert.equal(answer.ok, true)
  assert.equal(await readFile(full, 'utf8'), 'one\ntwo\n')

  const back = await writes.undo()
  assert.equal(back.ok, true)
  assert.equal(await readFile(full, 'utf8'), 'one\nthree\nfour\n')
  await rm(root, { recursive: true, force: true })
})

test('a file the agent edited since the snapshot is refused, not rewritten', async () => {
  const { root, full } = await dir('one\nsomebody else\n')
  const writes = createWrites(fakeGit(), 512_000)
  const [file] = parseDiff(DIFF)
  const answer = await writes.revert(root, 'a.ts', file, ['2-2'])
  assert.equal(answer.error, 'stale')
  assert.equal(await readFile(full, 'utf8'), 'one\nsomebody else\n')
  await rm(root, { recursive: true, force: true })
})

test('undo refuses when the file moved on, and drops that step', async () => {
  const { root, full } = await dir('one\nthree\nfour\n')
  const writes = createWrites(fakeGit(), 512_000)
  const [file] = parseDiff(DIFF)
  await writes.revert(root, 'a.ts', file, ['2-2', '-3'])
  await writeFile(full, 'one\ntwo\nagent touched\n')
  const back = await writes.undo()
  assert.equal(back.ok, false)
  assert.equal(back.error, 'stale')
  assert.equal(back.remaining, 0)
  assert.equal(await readFile(full, 'utf8'), 'one\ntwo\nagent touched\n')
  await rm(root, { recursive: true, force: true })
})

test('a rejected restore leaves no undo step behind', async () => {  const { root } = await dir('one\n')
  const writes = createWrites(fakeGit(), 512_000)
  assert.equal((await writes.restore(root, 'a.ts', 'HEAD')).error, 'restore_failed')
  assert.equal((await writes.undo()).ok, false)
  await rm(root, { recursive: true, force: true })
})

test('undo is refused while a merge owns the tree, and the step survives', async () => {
  const { root, full } = await dir('one\nthree\nfour\n')
  // The marker is what the conflict gate looks for; the same path git would report.
  const merging = async (_cwd: string, args: string[]) =>
    args[1] === '--git-path' && args[2] === 'MERGE_HEAD'
      ? { code: 0, stdout: 'MERGE_HEAD' }
      : (fakeGit() as any)(_cwd, args)
  const writes = createWrites(merging as any, 512_000)
  const [file] = parseDiff(DIFF)
  assert.equal((await writes.revert(root, 'a.ts', file, ['2-2', '-3'])).ok, true)
  await writeFile(join(root, 'MERGE_HEAD'), 'abc123\n')
  const back = await writes.undo()
  assert.equal(back.ok, false)
  assert.equal(back.error, 'conflict')
  // Nothing was written over the file the merge is still resolving.
  assert.equal(await readFile(full, 'utf8'), 'one\ntwo\n')
  assert.equal(back.remaining, 1)
  await rm(root, { recursive: true, force: true })
})
