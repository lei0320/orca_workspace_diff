// Straight-line checks on the unified-diff -> split-view parser. `orca plugin test .` runs this.
import { assert, test } from 'orca/testing'
import { addedFileDiff, formatSelection, parseDiff } from './diff'

const MODIFIED = `diff --git a/src/app.ts b/src/app.ts
index 1111111..2222222 100644
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,4 +1,5 @@ export function main() {
 const a = 1
-const b = 2
+const b = 3
+const c = 4
 return a
 }
`

test('pairs a change block row by row and keeps context on both sides', () => {
  const [file] = parseDiff(MODIFIED)
  assert.equal(file.path, 'src/app.ts')
  assert.equal(file.status, 'M')
  assert.equal(file.additions, 2)
  assert.equal(file.deletions, 1)

  const rows = file.hunks[0].rows
  assert.deepEqual(
    rows.map((r) => [r.left && r.left.n, r.right && r.right.n]),
    [
      [1, 1],
      [2, 2],
      [null, 3],
      [3, 4],
      [4, 5]
    ]
  )
  assert.equal(rows[1].left!.kind, 'del')
  assert.equal(rows[1].right!.kind, 'add')
  assert.equal(rows[3].left!.text, 'return a')
})

test('reads new, deleted, renamed and binary files', () => {
  const diff = `diff --git a/new.ts b/new.ts
new file mode 100644
--- /dev/null
+++ b/new.ts
@@ -0,0 +1,1 @@
+hi
diff --git a/gone.ts b/gone.ts
deleted file mode 100644
--- a/gone.ts
+++ /dev/null
@@ -1,1 +0,0 @@
-bye
diff --git a/before.ts b/after.ts
similarity index 90%
rename from before.ts
rename to after.ts
--- a/before.ts
+++ b/after.ts
@@ -1 +1 @@
-x
+y
diff --git a/logo.png b/logo.png
Binary files a/logo.png and b/logo.png differ
`
  const files = parseDiff(diff)
  assert.deepEqual(
    files.map((f) => [f.path, f.status, f.binary]),
    [
      ['new.ts', 'A', false],
      ['gone.ts', 'D', false],
      ['after.ts', 'R', false],
      ['logo.png', 'M', true]
    ]
  )
  assert.equal(files[2].oldPath, 'before.ts')
})

test('unquotes C-style paths', () => {
  const [file] = parseDiff(`diff --git "a/dir/\\303\\251.ts" "b/dir/\\303\\251.ts"
index 1111111..2222222 100644
--- "a/dir/\\303\\251.ts"
+++ "b/dir/\\303\\251.ts"
@@ -1 +1 @@
-a
+b
`)
  assert.equal(file.path, 'dir/é.ts')
})

test('named escapes are decoded, not taken literally', () => {
  // A path with a CR or a bell is legal; reading "\\r" as the letter r would open another file.
  const [file] = parseDiff(`diff --git "a/we\\rird\\tbell\\a.txt" "b/we\\rird\\tbell\\a.txt"
--- "a/we\\rird\\tbell\\a.txt"
+++ "b/we\\rird\\tbell\\a.txt"
@@ -1 +1 @@
-a
+b
`)
  assert.equal(file.path, 'we\rird\tbell\u0007.txt')
})

test('an untracked file becomes an all-added file', () => {
  const file = addedFileDiff('notes/todo.md', '- one\n- two\n')
  assert.equal(file.status, 'A')
  assert.equal(file.additions, 2)
  assert.equal(file.hunks[0].rows.length, 2)
  assert.equal(file.hunks[0].rows[0].left, null)
  assert.equal(file.hunks[0].rows[0].right!.text, '- one')
  assert.equal(file.hunks[0].header, '@@ -0,0 +1,2 @@')
})

test('formatSelection keeps both sides of a change block and names the file', () => {
  const rows = parseDiff(MODIFIED)[0].hunks[0].rows
  const text = formatSelection([{ repo: 'api', path: 'src/app.ts', rows }])
  assert.equal(
    text,
    ['```diff', 'api/src/app.ts', ' const a = 1', '-const b = 2', '+const b = 3', '+const c = 4', ' return a', ' }', '```'].join('\n')
  )
})

test('formatSelection names the commit a pick came from', () => {
  const rows = parseDiff(MODIFIED)[0].hunks[0].rows
  const text = formatSelection([{ repo: 'api', path: 'src/app.ts', hash: 'abcdef1234567890', rows }])
  assert.ok(text.startsWith('```diff\napi/src/app.ts @ abcdef1\n'))
})

test('formatSelection writes one block per file, without a repo when there is none', () => {
  const rows = parseDiff(MODIFIED)[0].hunks[0].rows.slice(1, 3)
  const text = formatSelection([
    { path: 'a.ts', rows },
    { path: 'b.ts', rows }
  ])
  assert.equal(text.split('```diff').length, 3)
  assert.ok(text.includes('```diff\na.ts\n'))
  assert.ok(text.includes('```diff\nb.ts\n'))
})

test('the viewed stamp follows the text, not the counts', () => {
  // Same file, same +1 −1, different word: the tick must fall off (counts alone kept it).
  const one = parseDiff('diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-let a = 1\n+let a = 2\n')[0]
  const two = parseDiff('diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-let a = 1\n+let a = 3\n')[0]
  assert.deepEqual([one.additions, one.deletions], [two.additions, two.deletions])
  assert.notEqual(one.stamp, two.stamp)
  // The same diff parsed twice is the same stamp, so a reload keeps the tick.
  const again = parseDiff('diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-let a = 1\n+let a = 2\n')[0]
  assert.equal(one.stamp, again.stamp)
})
