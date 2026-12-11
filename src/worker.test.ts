// End-to-end on a throwaway multi-repo folder: the worker shells out to real git and answers the
// two requests the panel makes. `orca plugin test .` runs it.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

function repo(path: string, files: Record<string, string>) {
  mkdirSync(path, { recursive: true })
  const run = (...args: string[]) => execFileSync('git', args, { cwd: path, stdio: 'pipe' })
  run('init', '-q', '-b', 'main')
  run('config', 'user.email', 'test@example.com')
  run('config', 'user.name', 'Test')
  for (const [name, text] of Object.entries(files)) writeFileSync(join(path, name), text)
  run('add', '.')
  run('commit', '-q', '-m', 'initial')
  return { path, run }
}

test('lists every changed repository of the workspace, then one file of it', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  const api = repo(join(root, 'api'), { 'app.ts': 'const a = 1\n' })
  const web = repo(join(root, 'web'), { 'page.ts': 'hello\n' })

  writeFileSync(join(api.path, 'app.ts'), 'const a = 2\nconst b = 3\n')
  writeFileSync(join(web.path, 'page.ts'), 'hello world\n')
  writeFileSync(join(web.path, 'new.txt'), 'one\ntwo\n')

  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }],
        truncated: false
      },
      'editor.open': { opened: true }
    }
  })
  const worker = await mountWorker(main, { host })
  const snapshot = await worker.request('diff.load')

  assert.equal(snapshot.workspace?.name, 'demo')
  assert.equal(snapshot.workspace?.workspaceId, 'w1')
  assert.deepEqual(
    snapshot.repos.map((r) => [r.name, r.files.map((f) => f.path)]),
    [
      ['api', ['app.ts']],
      ['web', ['new.txt', 'page.ts']]
    ]
  )
  const apiFile = snapshot.repos[0].files[0]
  assert.deepEqual([apiFile.status, apiFile.additions, apiFile.deletions], ['M', 2, 1])

  const answer = await worker.request('diff.file', { gen: snapshot.gen, root: api.path, path: 'app.ts' })
  assert.equal(answer.truncated, false)
  assert.deepEqual(
    answer.file?.hunks[0].rows.map((row) => [row.left?.n ?? null, row.right?.n ?? null]),
    [
      [1, 1],
      [null, 2]
    ]
  )
  // 'const a = 1' -> 'const a = 2': jsdiff marks '2' as the changed word on both sides.
  const changed = answer.file?.hunks[0].rows[0]
  assert.equal(changed?.left?.segs?.filter((seg) => seg.k === 'del').map((seg) => seg.v).join(''), '1')
  assert.equal(changed?.right?.segs?.filter((seg) => seg.k === 'add').map((seg) => seg.v).join(''), '2')

  const untracked = await worker.request('diff.file', { gen: snapshot.gen, root: web.path, path: 'new.txt' })
  assert.equal(untracked.file?.additions, 2)

  // GitLens-style options re-run git for one file: -w hides whitespace-only changes.
  const trims: { path: string; old: string; now: string }[] = [
    { path: 'pad.ts', old: 'one\n', now: 'one \n' }
  ]
  const padRepo = repo(join(root, 'pad'), { 'pad.ts': trims[0].old })
  writeFileSync(join(padRepo.path, 'pad.ts'), trims[0].now)
  const padSnap = await worker.request('diff.load')
  const padDefault = await worker.request('diff.file', { gen: padSnap.gen, root: padRepo.path, path: 'pad.ts' })
  assert.equal(padDefault.file?.hunks.length, 1) // whitespace counts by default
  const padWs = await worker.request('diff.file', { gen: padSnap.gen, root: padRepo.path, path: 'pad.ts', ws: false })
  assert.equal(padWs.file?.hunks.length, 0) // hidden with -w

  // GitHub-style expand: a wider -U shows the skipped context lines.
  const wide = repo(join(root, 'wide'), { 'big.ts': Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join('\n') + '\n' })
  writeFileSync(
    join(wide.path, 'big.ts'),
    Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join('\n').replace('line 20\n', 'line 20 changed\n') + '\n'
  )
  const wideSnap = await worker.request('diff.load')
  const narrowAnswer = await worker.request('diff.file', { gen: wideSnap.gen, root: wide.path, path: 'big.ts' })
  assert.equal(narrowAnswer.file?.hunks[0]?.rows.length, 7) // U3: 3 ctx rows + the del/add pair + 3 ctx rows
  // The tail expand band: 40 HEAD lines, last hunk row at 23 → 17 lines below.
  assert.equal(narrowAnswer.file?.after, 17)

  // GitHub-style local expand: the gap band fetches just its own skipped lines.
  const ctx = await worker.request('diff.context', { gen: wideSnap.gen, root: wide.path, path: 'big.ts', from: 24, count: 17 })
  assert.equal(ctx.lines?.length, 17)
  assert.equal(ctx.lines?.[0], 'line 24')
  assert.equal(ctx.lines?.[16], 'line 40')
  const ctxPage = await worker.request('diff.context', { gen: wideSnap.gen, root: wide.path, path: 'big.ts', from: 24, count: 5000 })
  assert.equal(ctxPage.lines?.length, 17) // caps at what the file has
  const ctxStale = await worker.request('diff.context', { gen: wideSnap.gen - 1, root: wide.path, path: 'big.ts', from: 24, count: 17 })
  assert.equal(ctxStale.stale, true)
  const ctxMissing = await worker.request('diff.context', { gen: wideSnap.gen, root: wide.path, path: 'nope.ts', from: 1, count: 5 })
  assert.equal(ctxMissing.error, 'file_changed')

  // GitLens's blame hover: the uncommitted new line, the committed old line.
  // (Blame only checks the generation, so the latest load's gen is the valid one.)
  const blameNew = await worker.request('diff.blame', { gen: wideSnap.gen, root: api.path, path: 'app.ts', side: 'new', line: 1 })
  assert.equal(blameNew.uncommitted, true)
  const blameOld = await worker.request('diff.blame', { gen: wideSnap.gen, root: api.path, path: 'app.ts', side: 'old', line: 1 })
  assert.equal(blameOld.author, 'Test')
  assert.equal(blameOld.summary, 'initial')
  assert.match(blameOld.hash || '', /^[0-9a-f]{7}$/)
  assert.ok((blameOld.when || 0) > 0)
  const blameStale = await worker.request('diff.blame', { gen: wideSnap.gen - 1, root: api.path, path: 'app.ts', side: 'old', line: 1 })
  assert.equal(blameStale.stale, true)
  const blameMissing = await worker.request('diff.blame', { gen: wideSnap.gen, root: web.path, path: 'new.txt', side: 'new', line: 1 })
  assert.equal(blameMissing.error, 'no_blame')

  const stale = await worker.request('diff.file', { gen: snapshot.gen - 1, root: api.path, path: 'app.ts' })
  assert.equal(stale.stale, true)

  // Shiki syntax highlighting: a .ts line ships as tokens with both themes' colors.
  const toks = changed?.right?.toks
  assert.ok(Array.isArray(toks) && toks.length > 1, 'tokens for a changed ts line')
  assert.equal(toks?.reduce((n, t) => n + t.t.length, 0), 'const a = 2'.length, 'tokens cover the line')
  assert.ok(toks?.every((t) => /^#[0-9a-f]{6}$/i.test(t.l) && /^#[0-9a-f]{6}$/i.test(t.d)), 'both theme colors')
  // Unknown extension stays plain: the untracked .txt carries no tokens.
  const txt = untracked.file?.hunks[0].rows[0]
  assert.equal(txt?.right?.toks, undefined)

  // GitLens's file history: the commits that touched this file, newest first.
  const hist = await worker.request('diff.history', { gen: wideSnap.gen, root: api.path, path: 'app.ts' })
  assert.deepEqual(hist.commits?.map((c) => [c.a, c.s]), [['Test', 'initial']])
  assert.ok(hist.commits?.[0].h && hist.commits?.[0].t > 0)
  const histStale = await worker.request('diff.history', { gen: wideSnap.gen - 1, root: api.path, path: 'app.ts' })
  assert.equal(histStale.stale, true)
  const histGone = await worker.request('diff.history', { gen: wideSnap.gen, root: web.path, path: 'new.txt' })
  assert.deepEqual(histGone.commits, [])

  // One commit's version of the file: `git show` of the initial commit is the whole add.
  const firstHash = hist.commits?.[0].h as string
  const commit = await worker.request('diff.commit', { gen: wideSnap.gen, root: api.path, path: 'app.ts', hash: firstHash })
  assert.equal(commit.file?.status, 'A')
  assert.equal(commit.file?.additions, 1)
  assert.ok(commit.file?.hunks[0].rows[0].right?.toks, 'commit rows are highlighted too')
  const commitStale = await worker.request('diff.commit', { gen: wideSnap.gen - 1, root: api.path, path: 'app.ts', hash: firstHash })
  assert.equal(commitStale.stale, true)
  const commitBad = await worker.request('diff.commit', { gen: wideSnap.gen, root: api.path, path: 'app.ts', hash: 'HEAD; rm -rf' })
  assert.equal(commitBad.error, 'no_commit')

  // GitLens's stashes: list them, then open one file of one stash as a diff.
  const stashRepo = repo(join(root, 'stashes'), { 's.ts': 'one\n' })
  const stashRun = (...args: string[]) => execFileSync('git', args, { cwd: stashRepo.path, stdio: 'pipe' })
  writeFileSync(join(stashRepo.path, 's.ts'), 'one\ntwo\n')
  stashRun('add', 's.ts')
  stashRun('stash', 'push', '-q', '-m', 'wip: two')
  writeFileSync(join(stashRepo.path, 'extra.txt'), 'extra\n')
  stashRun('add', 'extra.txt')
  stashRun('stash', 'push', '-q', '-m', 'wip: extra file')
  // A non-ASCII name and a rename: both used to come back C-escaped and unopenable.
  mkdirSync(join(stashRepo.path, '文档'))
  writeFileSync(join(stashRepo.path, '文档/说明.md'), '你好\n')
  stashRun('add', '文档/说明.md')
  stashRun('mv', 's.ts', '文档/改名.md')
  stashRun('stash', 'push', '-q', '-m', 'wip: 中文')
  const stashSnap = await worker.request('diff.load')
  const stashes = await worker.request('diff.stashes', { gen: stashSnap.gen, root: stashRepo.path })
  assert.deepEqual(
    stashes.stashes?.map((st) => [
      st.ref,
      st.message.endsWith('wip: extra file') || st.message.endsWith('wip: two') || st.message.endsWith('wip: 中文'),
      st.files.map((f) => [f.path, f.status, f.additions, f.deletions])
    ]),
    [
      ['stash@{0}', true, [['文档/改名.md', 'M', 0, 0], ['文档/说明.md', 'A', 1, 0]]],
      ['stash@{1}', true, [['extra.txt', 'A', 1, 0]]],
      ['stash@{2}', true, [['s.ts', 'M', 1, 0]]]
    ]
  )
  assert.ok(stashes.stashes?.[0].when > 0)

  // The non-ASCII path opens: it must be the decoded name, not git's C-style escape.
  const stashZh = await worker.request('diff.stash', {
    gen: stashSnap.gen,
    root: stashRepo.path,
    path: '文档/说明.md',
    ref: 'stash@{0}'
  })
  assert.equal(stashZh.file?.status, 'A')
  const stashFile = await worker.request('diff.stash', {
    gen: stashSnap.gen,
    root: stashRepo.path,
    path: 's.ts',
    ref: 'stash@{2}'
  })
  assert.equal(stashFile.file?.status, 'M')
  // The stash holds only the 'two' addition; 'one' is the base commit's context line.
  assert.deepEqual(stashFile.file?.hunks[0].rows.map((row) => [row.left?.text ?? null, row.right?.text ?? null]), [['one', 'one'], [null, 'two']])
  const stashStale = await worker.request('diff.stashes', { gen: stashSnap.gen - 1, root: stashRepo.path })
  assert.equal(stashStale.stale, true)
  const stashBad = await worker.request('diff.stash', { gen: stashSnap.gen, root: stashRepo.path, path: 's.ts', ref: 'HEAD; rm -rf' })
  assert.equal(stashBad.error, 'no_stash')


  // A rename that also edits keeps its counts: -z numstat puts the counts on their own record
  // and the two paths on the records after it, so "rest.length === 1" alone read +0 −0.
  const renamed = repo(join(root, 'stash-rename'), { 'r.ts': 'a\nb\nc\nd\ne\nf\ng\nh\n' })
  const renamedRun = (...args: string[]) => execFileSync('git', args, { cwd: renamed.path, stdio: 'pipe' })
  renamedRun('mv', 'r.ts', 'r2.ts')
  writeFileSync(join(renamed.path, 'r2.ts'), 'a\nb\nc\nd\ne\nf\ng\nh\nNEW\n')
  renamedRun('add', 'r2.ts')
  renamedRun('stash', 'push', '-q', '-m', 'wip: rename with edit')
  const renamedSnap = await worker.request('diff.load')
  const renamedStashes = await worker.request('diff.stashes', { gen: renamedSnap.gen, root: renamed.path })
  assert.deepEqual(
    renamedStashes.stashes?.[0]?.files.map((f) => [f.path, f.status, f.additions, f.deletions]),
    [['r2.ts', 'M', 1, 0]]
  )


  // The header's "Open in editor": the worker forwards the absolute path to Orca's editor.
  const opened = await worker.request('diff.open', { workspaceId: 'w1', root: api.path, path: 'app.ts' })
  assert.deepEqual(opened, { opened: true })
  // Orca's editor wants the path inside the workspace, not the repository's absolute one.
  assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'w1', path: 'api/app.ts' }])
  // No workspace id means nowhere to open it: the panel shows that instead of failing.
  const openedNowhere = await worker.request('diff.open', { root: api.path, path: 'app.ts' })
  assert.deepEqual(openedNowhere, { opened: false })
  assert.equal(host.callsOf('editor.open').length, 1)

  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('25 repositories: the old 20-repository cap is gone', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-many-'))
  for (let i = 0; i < 25; i++) repo(join(root, 'dir' + i), { 'f.txt': 'x\n' })
  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'many', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'many', path: root, branch: 'main', hostId: null }],
        truncated: false
      }
    }
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('diff.load')
  assert.equal(snap.repos?.length, 25)
  assert.equal(snap.truncated, false)
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('finds repositories at any depth, names them by their path, and skips build folders', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-deep-'))
  const services = repo(join(root, 'platform', 'services', 'api'), { 'a.ts': 'a\n' })
  const apps = repo(join(root, 'platform', 'apps', 'api'), { 'b.ts': 'b\n' })
  const skipped = repo(join(root, 'build', 'vendor-lib'), { 'c.ts': 'c\n' })
  writeFileSync(join(services.path, 'a.ts'), 'x\n')
  writeFileSync(join(apps.path, 'b.ts'), 'x\n')
  writeFileSync(join(skipped.path, 'c.ts'), 'x\n')
  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'folder', name: 'demo', path: root, branch: null, hostId: null }],
        truncated: false
      }
    }
  })
  const worker = await mountWorker(main, { host })
  const snapshot = await worker.request('diff.load')
  // Both repositories are called `api`: the name the panel filters by is their path.
  assert.deepEqual(snapshot.repos.map((r) => r.name).sort(), ['platform/apps/api', 'platform/services/api'])
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('selection: copy flag puts the block on the system clipboard, sendText when an agent has a terminal', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-sel-'))
  const api = repo(join(root, 'api'), { 'app.ts': 'const a = 1\n' })
  writeFileSync(join(api.path, 'app.ts'), 'const a = 2\n')
  const noTerminal = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'sel', terminals: [] },
      'workspace.list': { workspaces: [], truncated: false },
      'agents.list': { agents: [{ terminalId: null, title: null, agent: 'pi', state: 'working', stateStartedAt: 1, sessionId: 's1', task: null }] }
    }
  })
  // `cat` stands in for pbcopy: same stdin/exit-code contract, and the test never touches the real clipboard.
  process.env.WORKSPACE_DIFF_CLIP = 'cat'
  try {
    const plain = await mountWorker(main, { host: noTerminal })
    const files = [{ path: 'app.ts', root: api.path, rows: [{ kind: 'ctx' as const, text: 'const a = 2', left: { n: 1, kind: 'ctx' as const, text: 'const a = 2' }, right: { n: 1, kind: 'ctx' as const, text: 'const a = 2' } }] }]
    const copied = await plain.request('diff.selection', { files, copy: true })
    assert.equal(copied.sent, false)
    assert.equal(copied.copied, true)
    // No terminal behind the chat: the block still reaches the clipboard instead of erroring out.
    const delivered = await plain.request('diff.selection', { files })
    assert.equal(delivered.sent, false)
    assert.equal(delivered.copied, true)
    assert.ok(delivered.text.includes('app.ts'))
    // The prefetch also reports that nothing here can be typed into, so the panel
    // hides the add-to-chat button and keeps the drag handle.
    const draftNoTerm = await plain.request('diff.selection', { files, draft: true })
    assert.equal(draftNoTerm.sent, false)
    assert.equal(draftNoTerm.canType, false)
    await plain.deactivate()

    process.env.WORKSPACE_DIFF_CLIP = 'definitely-not-a-real-command'
    const broken = await mountWorker(main, { host: noTerminal })
    const failed = await broken.request('diff.selection', { files, copy: true })
    assert.equal(failed.copied, false)
    await broken.deactivate()

    const withTerminal = mockHost({
      results: {
        'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'sel', terminals: [] },
        'workspace.list': { workspaces: [], truncated: false },
        'agents.list': { agents: [{ terminalId: 'term1', title: 'coding', agent: 'codex', state: 'working', stateStartedAt: 2, sessionId: 's2', task: null }] },
        'terminal.sendText': { accepted: true }
      }
    })
    const typing = await mountWorker(main, { host: withTerminal })
    const typed = await typing.request('diff.selection', { files })
    assert.equal(typed.sent, true)
    assert.equal(typed.agent, 'coding')
    // The drag handle's prefetch: the same block, but nothing typed and nothing copied.
    const typedBefore = withTerminal.callsOf('terminal.sendText').length
    const draft = await typing.request('diff.selection', { files, draft: true })
    assert.equal(draft.sent, false)
    assert.equal(draft.copied, undefined)
    assert.ok(draft.text.includes('app.ts'))
    assert.equal(draft.canType, true)
    assert.equal(withTerminal.callsOf('terminal.sendText').length, typedBefore)
    await typing.deactivate()
  } finally {
    delete process.env.WORKSPACE_DIFF_CLIP
  }
})

test('an unborn repository still lists staged files, and diff.copy routes around the frame', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  const fresh = join(root, 'fresh')
  mkdirSync(fresh, { recursive: true })
  const run = (...args: string[]) => execFileSync('git', args, { cwd: fresh, stdio: 'pipe' })
  run('init', '-q', '-b', 'main')
  run('config', 'user.email', 'test@example.com')
  run('config', 'user.name', 'Test')
  writeFileSync(join(fresh, 'staged.ts'), 'const x = 1\n')
  run('add', 'staged.ts')

  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }],
        truncated: false
      }
    }
  })
  const worker = await mountWorker(main, { host })
  // No commits yet: `git diff HEAD` fails, and the panel must not swallow the staged file.
  const snap = await worker.request('diff.load')
  const repo = snap.repos.find((r) => r.name === 'fresh')
  assert.ok(repo, 'the unborn repository is listed')
  assert.equal(repo.files[0]?.path, 'staged.ts')
  assert.equal(repo.files[0]?.status, 'A')
  assert.equal(repo.files[0]?.additions, 1)

  try {
    process.env.WORKSPACE_DIFF_CLIP = 'true' // /usr/bin/true reads and discards stdin
    const copied = await worker.request('diff.copy', { text: 'fresh/staged.ts' })
    assert.equal(copied.copied, true)
    const empty = await worker.request('diff.copy', { text: '   ' })
    assert.equal(empty.copied, false)
    assert.equal(empty.error, 'empty_selection')
  } finally {
    delete process.env.WORKSPACE_DIFF_CLIP
  }
  await worker.deactivate()
})

// VS Code's Revert Selected Ranges and GitLens's Restore Changes both write the working tree,
// so these cases check the file on disk, not only the answer.
test('expanding a gap whose sides drifted reads the old text from HEAD', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  const shift = repo(join(root, 'shift'), { 's.ts': 'a\nb\nc\nd\ne\n' })
  writeFileSync(join(shift.path, 's.ts'), 'a\nb\nNEW\nc\nd\ne\n')
  writeFileSync(join(shift.path, 'fresh.ts'), 'x\n')
  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }],
        truncated: false
      }
    }
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('diff.load')
  // A gap whose old and new numbers drifted holds HEAD's lines on the old side: the worktree
  // line at the same index is a different line there.
  const oldSide = await worker.request('diff.context', { gen: snap.gen, root: shift.path, path: 's.ts', from: 4, count: 2, side: 'old' })
  const newSide = await worker.request('diff.context', { gen: snap.gen, root: shift.path, path: 's.ts', from: 5, count: 2 })
  assert.deepEqual(oldSide.lines, ['d', 'e'])
  assert.deepEqual(newSide.lines, ['d', 'e'])
  // Untracked: HEAD has no such file, so the old side answers empty instead of failing.
  const noOld = await worker.request('diff.context', { gen: snap.gen, root: shift.path, path: 'fresh.ts', from: 1, count: 1, side: 'old' })
  assert.deepEqual(noOld.lines, [])

  await worker.deactivate()
})

// An answer holding an `undefined` value is not JSON, and the panel bridge refuses it with
// "answered with a non-JSON value" — so a key the panel must not see has to be absent, not empty.
test('a truncated answer carries no undefined field', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  const big = repo(join(root, 'big'), { 'big.ts': 'x\n' })
  const lines = Array.from({ length: 6000 }, (_, i) => 'const value' + i + ' = "' + 'a'.repeat(80) + '"')
  writeFileSync(join(big.path, 'big.ts'), lines.join('\n') + '\n')
  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }],
        truncated: false
      }
    }
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('diff.load')
  const answer = (await worker.request('diff.file', { gen: snap.gen, root: big.path, path: 'big.ts' })) as {
    truncated: boolean
    cut?: number
    file?: object
  }
  assert.equal(answer.truncated, true)
  assert.ok((answer.cut ?? 0) > 0)
  const bad: string[] = []
  const walk = (value: unknown, at: string) => {
    if (value === undefined) bad.push(at)
    else if (value && typeof value === 'object') for (const key of Object.keys(value)) walk((value as Record<string, unknown>)[key], at + '.' + key)
  }
  walk(answer, 'answer')
  assert.deepEqual(bad, [])
  assert.equal(Object.hasOwn(answer.file ?? {}, 'after'), false)
  await worker.deactivate()
})

// Once the budget is gone, every later row goes too: a small row that fits would appear
// below a hole the answer never mentions.
test('a cut answer drops every row after the cut, not just the expensive ones', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  const big = repo(join(root, 'wide'), { 'wide.ts': 'x\n' })
  const lines = Array.from({ length: 3000 }, (_, i) => (i % 2 ? 'small' + i : 'const big' + i + ' = "' + 'a'.repeat(400) + '"'))
  writeFileSync(join(big.path, 'wide.ts'), lines.join('\n') + '\n')
  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }],
        truncated: false
      }
    }
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('diff.load')
  const answer = (await worker.request('diff.file', { gen: snap.gen, root: big.path, path: 'wide.ts' })) as {
    truncated: boolean
    cut?: number
    file: { hunks: { rows: { left?: { n: number }; right?: { n: number } }[] }[] }
  }
  assert.equal(answer.truncated, true)
  const kept = answer.file.hunks.flatMap((hunk) => hunk.rows).length
  // Every kept row comes before the first dropped one, and the rest are counted as cut.
  const firstDropped = kept + 1
  const lastKept = answer.file.hunks.at(-1)?.rows.at(-1)
  const lastNumber = lastKept?.right?.n ?? lastKept?.left?.n ?? 0
  assert.equal(lastNumber, Math.min(lines.length, firstDropped - 1))
  assert.equal(kept + (answer.cut ?? 0), lines.length)
  await worker.deactivate()
})

// ⌘F counts every match; only the jump list is capped, and a file with more matches than the
// cap must still count as one file (it used to be dropped from the file count entirely).
test('the search counts files over every match, not over the 500 kept hits', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  const many = repo(join(root, 'many'), { 'a.txt': 'x\n' })
  writeFileSync(join(many.path, 'a.txt'), Array.from({ length: 700 }, (_, i) => 'hit ' + i).join('\n') + '\n')
  writeFileSync(join(many.path, 'b.txt'), 'hit once\n')
  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }],
        truncated: false
      }
    }
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('diff.load')
  const found = (await worker.request('diff.search', { gen: snap.gen, q: 'hit' })) as {
    total: number
    files: number
    hits: unknown[]
    capped: boolean
  }
  assert.equal(found.total, 701)
  assert.equal(found.files, 2)
  assert.equal(found.hits.length, 500)
  assert.equal(found.capped, true)
  // Nothing matches: no file, no hit, nothing capped.
  const none = (await worker.request('diff.search', { gen: snap.gen, q: 'needle' })) as {
    total: number
    files: number
    hits: unknown[]
    capped: boolean
  }
  assert.deepEqual([none.total, none.files, none.hits.length, none.capped], [0, 0, 0, false])
  await worker.deactivate()
})

// Every cached handler goes through the same staleness gate: a snapshot's generation is the
// panel's only claim on it, so a request from an older one must never read the new rows.
test('a request from a generation the cache has moved past is refused', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  const one = repo(join(root, 'one'), { 'a.ts': 'const a = 1\n' })
  writeFileSync(join(one.path, 'a.ts'), 'const a = 2\n')
  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }],
        truncated: false
      }
    }
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('diff.load')
  const stale = snap.gen + 1
  for (const [type, payload] of [
    ['diff.file', { root: one.path, path: 'a.ts' }],
    ['diff.context', { root: one.path, path: 'a.ts', from: 1, count: 2 }],
    ['diff.history', { root: one.path, path: 'a.ts' }],
    ['diff.stashes', { root: one.path }],
    ['diff.blame', { root: one.path, path: 'a.ts', side: 'new', line: 1 }]
  ] as const) {
    const answer = await worker.request(type, { ...payload, gen: stale })
    assert.equal(answer.stale, true, type + ' read a stale cache')
    assert.equal(answer.error, undefined, type + ' answered an error instead of stale')
  }

  await worker.deactivate()
})

test('a picked line longer than the view keeps its cell cut, and still reverts', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  const long = 'const x = ' + 'a'.repeat(700)
  const dir = repo(join(root, 'long'), { 'l.ts': long + '\nkeep\n' })
  writeFileSync(join(dir.path, 'l.ts'), long + ' changed\nkeep\n')
  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }],
        truncated: false
      }
    }
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('diff.load')
  const answer = await worker.request('diff.file', { gen: snap.gen, root: dir.path, path: 'l.ts' })
  const rows = answer.file?.hunks.flatMap((hunk) => hunk.rows) ?? []
  const pair = rows.find((row) => row.left?.kind === 'del' && row.right?.kind === 'add')
  assert.ok(pair?.right, 'the replaced line is a del+add pair')
  assert.ok(pair.right.text.length === 501 && pair.right.text.endsWith('…'), 'the cell carries the cut')
  // The drift gate compares against the file, which still holds the whole line.
  const id = (pair.left ? pair.left.n : '') + '-' + (pair.right ? pair.right.n : '')
  const back = await worker.request('diff.revert', { gen: snap.gen, root: dir.path, path: 'l.ts', ids: [id] })
  assert.equal(back.ok, true)
  assert.equal(readFileSync(join(dir.path, 'l.ts'), 'utf8'), long + '\nkeep\n')
  await worker.deactivate()
})

test('reverts picked rows in one write, undoes it, and restores the whole file', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  const dir = repo(join(root, 'app'), { 'a.ts': 'one\ntwo\nthree\nfour\n' })
  const file = join(dir.path, 'a.ts')
  // One replaced line in the middle, one line deleted at the end.
  writeFileSync(file, 'one\nTWO\nthree\n')

  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }],
        truncated: false
      }
    }
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('diff.load')
  const answer = await worker.request('diff.file', { gen: snap.gen, root: dir.path, path: 'a.ts' })
  const rows = answer.file?.hunks.flatMap((hunk) => hunk.rows) ?? []
  // The panel's row id: the same formula the picker stores.
  const id = (row: (typeof rows)[number]) => (row.left ? row.left.n : '') + '-' + (row.right ? row.right.n : '')
  const pair = rows.find((row) => row.left?.kind === 'del' && row.right?.kind === 'add')
  const tail = rows.find((row) => row.left?.kind === 'del' && !row.right)
  assert.ok(pair && tail, 'the replaced pair and the deleted tail are both in the rows')

  // The pair as one pick: the old line comes back, the new one goes away.
  const reverted = await worker.request('diff.revert', { gen: snap.gen, root: dir.path, path: 'a.ts', ids: [id(pair)] })
  assert.equal(reverted.ok, true)
  assert.deepEqual([reverted.removed, reverted.restored], [1, 1])
  assert.equal(readFileSync(file, 'utf8'), 'one\ntwo\nthree\n')

  // One step of undo: the bytes the write replaced, back in place.
  assert.equal((await worker.request('diff.undo', {})).ok, true)
  assert.equal(readFileSync(file, 'utf8'), 'one\nTWO\nthree\n')

  // An agent editing the file after the write makes undo a no-op: putting the old bytes back
  // would drop that edit.
  const undoPair = await worker.request('diff.revert', { gen: snap.gen, root: dir.path, path: 'a.ts', ids: [id(pair)] })
  assert.equal(undoPair.ok, true)
  writeFileSync(file, 'one\nAGENT WROTE THIS\nthree\n')
  const refused = await worker.request('diff.undo', {})
  assert.equal(refused.ok, false)
  assert.equal(refused.error, 'stale')
  assert.equal(readFileSync(file, 'utf8'), 'one\nAGENT WROTE THIS\nthree\n')
  // The refused step is spent, not kept: the file is back where the diff expects it.
  writeFileSync(file, 'one\nTWO\nthree\n')

  // A deletion at the end of the file goes back at the end.
  const restoredTail = await worker.request('diff.revert', { gen: snap.gen, root: dir.path, path: 'a.ts', ids: [id(tail)] })
  assert.equal(restoredTail.restored, 1)
  assert.equal(readFileSync(file, 'utf8'), 'one\nTWO\nthree\nfour\n')

  // The whole-file restore ignores the index and takes the file from HEAD.
  const back = await worker.request('diff.restore', { gen: snap.gen, root: dir.path, path: 'a.ts' })
  assert.equal(back.ok, true)
  assert.equal(readFileSync(file, 'utf8'), 'one\ntwo\nthree\nfour\n')

  // A file the agent edited since the snapshot is refused, not mangled.
  writeFileSync(file, 'one\nCHANGED ELSEWHERE\nthree\nfour\n')
  const stale = await worker.request('diff.revert', { gen: snap.gen, root: dir.path, path: 'a.ts', ids: [id(pair)] })
  assert.equal(stale.error, 'stale')
  assert.equal(readFileSync(file, 'utf8'), 'one\nCHANGED ELSEWHERE\nthree\nfour\n')
  const noRef = await worker.request('diff.restore', { gen: snap.gen, root: dir.path, path: 'a.ts', ref: '-x' })
  assert.equal(noRef.error, 'no_ref')

  // CRLF and the missing end-of-file newline both survive a revert: git diff shows neither.
  writeFileSync(file, 'one\r\nTWO\r\nthree\r\n')
  const crlf = await worker.request('diff.file', { gen: snap.gen, root: dir.path, path: 'a.ts' })
  const crlfRows = crlf.file?.hunks.flatMap((hunk) => hunk.rows) ?? []
  const crlfPair = crlfRows.find((row) => row.left?.kind === 'del' && row.right?.kind === 'add')
  assert.ok(crlfPair)
  await worker.request('diff.revert', { gen: snap.gen, root: dir.path, path: 'a.ts', ids: [id(crlfPair)] })
  assert.equal(readFileSync(file, 'utf8'), 'one\r\ntwo\r\nthree\r\n')

  // An untracked file has no HEAD version: a picked line is just deleted; the file is not.
  writeFileSync(join(dir.path, 'new.txt'), 'a\nb\n')
  const fresh = await worker.request('diff.load')
  const added = await worker.request('diff.file', { gen: fresh.gen, root: dir.path, path: 'new.txt' })
  const addedIds = (added.file?.hunks.flatMap((hunk) => hunk.rows) ?? []).map(id)
  assert.deepEqual(addedIds, ['-1', '-2'])
  const cut = await worker.request('diff.revert', { gen: fresh.gen, root: dir.path, path: 'new.txt', ids: ['-2'] })
  assert.equal(cut.ok, true)
  assert.equal(readFileSync(join(dir.path, 'new.txt'), 'utf8'), 'a\n')

  // A pick that spanned two files writes two files: undo takes them back one per click,
  // newest first, and reports how many writes are still on the stack.
  // Drain the writes stacked by the scenarios above, so the stack starts empty here.
  while ((await worker.request('diff.undo', {})).remaining) { /* test scaffolding, not user action */ }
  writeFileSync(file, 'one\nTWO\nthree\nfour\n')
  writeFileSync(join(dir.path, 'b.ts'), 'x\nY\n')
  const two = await worker.request('diff.load')
  const fa = await worker.request('diff.file', { gen: two.gen, root: dir.path, path: 'a.ts' })
  const fb = await worker.request('diff.file', { gen: two.gen, root: dir.path, path: 'b.ts' })
  const rowId2 = (row: (typeof rows)[number]) => (row.left ? row.left.n : '') + '-' + (row.right ? row.right.n : '')
  const pa = (fa.file?.hunks.flatMap((hunk) => hunk.rows) ?? []).find((row) => row.right?.kind === 'add')
  const pb = (fb.file?.hunks.flatMap((hunk) => hunk.rows) ?? []).find((row) => row.right?.kind === 'add')
  await worker.request('diff.revert', { gen: two.gen, root: dir.path, path: 'a.ts', ids: [rowId2(pa!)] })
  await worker.request('diff.revert', { gen: two.gen, root: dir.path, path: 'b.ts', ids: [rowId2(pb!)] })
  const undoB = await worker.request('diff.undo', {})
  assert.equal(undoB.ok, true)
  assert.equal(undoB.remaining, 1)
  assert.ok(String(undoB.file).endsWith('b.ts'))
  assert.equal(readFileSync(join(dir.path, 'b.ts'), 'utf8'), 'x\nY\n')
  const undoA = await worker.request('diff.undo', {})
  assert.equal(undoA.remaining, 0)
  assert.equal(readFileSync(file, 'utf8'), 'one\nTWO\nthree\nfour\n')

  // A rebase in flight owns the file: restoring would clobber the conflict resolution.
  mkdirSync(join(dir.path, '.git', 'rebase-apply'))
  const midRebase = await worker.request('diff.restore', { gen: two.gen, root: dir.path, path: 'a.ts' })
  assert.equal(midRebase.error, 'conflict')
  rmSync(join(dir.path, '.git', 'rebase-apply'), { recursive: true })

  await worker.deactivate()
})

// Undo used to skip a restore that had nothing to back up (a deleted file being recreated), so
// the bar's Undo button silently reverted an older, unrelated write instead.
test('restoring a deleted file is undoable: undo removes it again', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  const dir = repo(join(root, 'app'), { 'gone.ts': 'a\nb\n' })
  const file = join(dir.path, 'gone.ts')
  rmSync(file)

  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }], truncated: false }
    }
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('diff.load')
  const back = await worker.request('diff.restore', { gen: snap.gen, root: dir.path, path: 'gone.ts' })
  assert.equal(back.ok, true)
  assert.equal(readFileSync(file, 'utf8'), 'a\nb\n')
  const undo = await worker.request('diff.undo', {})
  assert.equal(undo.ok, true)
  assert.equal(existsSync(file), false, 'undo put the tree back the way the write found it')
  await worker.deactivate()
})

// `..foo` in the workspace root is a name, not a parent step.
test('a file named with two dots stays inside the workspace', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  const dir = repo(join(root, 'app'), { 'a.ts': 'x\n' })
  writeFileSync(join(dir.path, '..foo'), 'y\n')

  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }], truncated: false },
      'editor.open': { opened: true }
    }
  })
  const worker = await mountWorker(main, { host })
  await worker.request('diff.load')
  assert.deepEqual(await worker.request('diff.open', { workspaceId: 'w1', root: dir.path, path: '..foo' }), { opened: true })
  assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'w1', path: 'app/..foo' }])
  await worker.deactivate()
})

// A clipboard command that dies before reading its stdin used to raise an unhandled EPIPE,
// which takes the whole worker down.
test('a clipboard command that exits early does not crash the worker', async () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-diff-'))
  repo(join(root, 'app'), { 'a.ts': 'x\n' })
  const host = mockHost({
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'main', displayName: 'demo', terminals: [] },
      'workspace.list': { workspaces: [{ id: 'w1', kind: 'worktree', name: 'demo', path: root, branch: 'main', hostId: null }], truncated: false }
    }
  })
  const worker = await mountWorker(main, { host })
  process.env.WORKSPACE_DIFF_CLIP = 'false' // exits at once, never reads stdin
  try {
    const big = 'x'.repeat(200_000)
    assert.equal((await worker.request('diff.copy', { text: big })).copied, false)
    // Still answering: the failed write did not take the process with it.
    assert.ok((await worker.request('diff.load')).gen > 0)
  } finally {
    delete process.env.WORKSPACE_DIFF_CLIP
  }
  await worker.deactivate()
})
