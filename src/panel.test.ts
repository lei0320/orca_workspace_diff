// The panel's pure helpers, driven without a browser: the inline script runs in a bare VM
// with the frame API stubbed, and only functions that touch no DOM are exercised. Logic that
// needs the page still belongs to the CDP harness.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const html = readFileSync(new URL('./panel.html', import.meta.url), 'utf8')
const code = /<script>([\s\S]*)<\/script>/.exec(html)?.[1] ?? ''

/** Anything the DOM would give back; the tested helpers never look at it. */
const stub = (): unknown =>
  new Proxy(function () {}, {
    get: (_t, key) => (key === 'classList' ? { add() {}, remove() {}, toggle() {}, contains: () => false } : key === 'style' ? {} : key === 'dataset' ? {} : key === 'length' ? 0 : stub()),
    set: () => true,
    apply: () => stub(),
    has: () => true
  })

function load(): { FK: any; rowId: (row: any) => string; ERRORS: Record<string, [string, string]> } {
  const noop = () => {}
  const context: Record<string, unknown> = {
    document: stub(),
    window: {
      addEventListener: noop,
      matchMedia: () => ({ matches: false, addEventListener: noop }),
      orca: {
        on: noop,
        locale: 'en',
        plugin: { request: async () => ({}), on: noop },
        host: { call: async () => ({}) },
        storage: { get: async () => null, set: async () => {} }
      }
    },
    localStorage: { getItem: () => null, setItem: noop },
    navigator: { clipboard: {} },
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 0,
    setTimeout,
    clearTimeout,
    console,
    innerHeight: 900,
    innerWidth: 1200,
    devicePixelRatio: 2,
    addEventListener: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop })
  }
  context.globalThis = context
  vm.runInNewContext(code, context, { filename: 'panel.html' })
  return (context.window as any).__wdPure
}

test('row keys name their view, and a commit or stash key never reads as a worktree key', () => {
  const { FK } = load()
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

test('a row id survives the layouts a re-render can switch between', () => {
  const { rowId } = load()
  assert.equal(rowId({ left: { n: 12 }, right: { n: 13 } }), '12-13')
  assert.equal(rowId({ left: null, right: { n: 4 } }), '-4')
  assert.equal(rowId({ left: { n: 9 }, right: null }), '9-')
})

// The panel cannot import the worker, so the table is the only contract between them: a code
// the worker answers with but the table lacks reaches the reader as an English enum value.
test('every code the worker can answer with is spelled out in both languages', () => {
  const { ERRORS } = load()
  const codes = new Set<string>()
  for (const file of ['./worker.ts', './revert.ts']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
    for (const match of source.matchAll(/error: '([a-z_]+)'/g)) codes.add(match[1])
  }
  assert.ok(codes.size > 10, 'the scan found no codes — the pattern went stale')
  const missing = [...codes].filter((code) => !ERRORS[code])
  assert.deepEqual(missing, [])
  for (const [code, text] of Object.entries(ERRORS)) {
    assert.equal(text.length, 2, code + ' needs a Chinese and an English line')
    assert.ok(text[0].trim() && text[1].trim(), code + ' has an empty line')
  }
})
