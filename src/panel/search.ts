// Content search over the rendered rows. The worker counts and locates every match, so Enter can
// reach a row no slab has built yet; marks only land on rows that are built, and a re-render
// asks for them again. The query, the hits and the current hit are this module's own state —
// the panel reads `query()` and calls the verbs.
export type SearchDeps = Record<string, any>

export function createSearch(deps: SearchDeps) {
  const { api, L, state, $, el, setCollapsed, isOpen, load, FK } = deps as {
    api: any
    L: Record<string, any>
    state: Record<string, any>
    $: (id: string) => any
    el: (tag: string, cls?: string | null, text?: string) => any
    setCollapsed: (section: any, closed: boolean, quiet?: boolean) => void
    isOpen: (section: any) => boolean
    load: () => Promise<void>
    FK: { worktree: (root: string, path: string) => string }
  }

  let q = ''
  let hits: { id: string; path: string; root: string }[] = []
  let cur = -1
  let timer: any = 0

  function schedule(): void {
    clearTimeout(timer)
    timer = setTimeout(apply, 60)
  }

  /** Splits each text node around the matches that fall inside it, so a match spanning two
   *  Shiki tokens still marks. A cross-node match becomes one mark per node: two Enter stops
   *  for one visible match, which the counter also counts. */
  function wrapMatches(nodes: any[], spans: [number, number][]): void {
    for (const { node, start } of nodes) {
      const end = start + node.nodeValue.length
      const local: [number, number][] = []
      for (const [s, e] of spans) {
        const a = Math.max(s, start)
        const b = Math.min(e, end)
        if (a < b) local.push([a - start, b - start])
      }
      if (!local.length) continue
      const text = node.nodeValue
      const frag = document.createDocumentFragment()
      let pos = 0
      for (const [a, b] of local) {
        if (a > pos) frag.append(document.createTextNode(text.slice(pos, a)))
        frag.append(el('mark', 'hit', text.slice(a, b)))
        pos = b
      }
      if (pos < text.length) frag.append(document.createTextNode(text.slice(pos)))
      node.parentNode.replaceChild(frag, node)
    }
  }

  function clear(): void {
    for (const mark of Array.from(document.querySelectorAll('#diff mark.hit'))) {
      const parent = mark.parentNode as any
      parent.replaceChild(document.createTextNode(mark.textContent), mark)
      parent.normalize()
    }
  }

  async function apply(): Promise<void> {
    const prevRow = hits[cur]
    clear()
    const query = q.trim()
    if (!query) {
      hits = []
      cur = -1
      $('scount').hidden = true
      return
    }
    const answer = await api.plugin.request('diff.search', { gen: state.gen, q: query })
    if (query !== q.trim()) return
    if (answer.stale) return load()
    hits = answer.hits || []
    cur = prevRow ? hits.findIndex((hit) => hit.id === prevRow.id && hit.path === prevRow.path && hit.root === prevRow.root) : -1
    markBuilt(query.toLowerCase())
    markCurrent(currentRow())
    const scount = $('scount')
    scount.hidden = false
    const total = answer.total || 0
    scount.textContent = !total ? L.searchNone : total > hits.length ? hits.length + '+' : total
  }

  /** Marks the matches in the rows already rendered (a shrunk or filtered view). */
  function markPanes(panes: any, needle: string, budget: number): number {
    let count = 0
    for (const pane of Array.from(panes) as any[]) {
      if (count >= budget) break
      // One string per pane, so a match may cross the token spans highlighting cut.
      const nodes: { node: any; start: number }[] = []
      const parts: string[] = []
      let total = 0
      const walker = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        nodes.push({ node: n, start: total })
        parts.push(n.nodeValue as string)
        total += (n.nodeValue as string).length
      }
      const low = parts.join('').toLowerCase()
      const spans: [number, number][] = []
      let idx = low.indexOf(needle)
      while (idx >= 0 && count < budget) {
        spans.push([idx, idx + needle.length])
        count++
        idx = low.indexOf(needle, idx + needle.length)
      }
      if (spans.length) wrapMatches(nodes, spans)
    }
    return count
  }

  function markBuilt(needle: string): void {
    markPanes(document.querySelectorAll('#diff td.code'), needle, 500)
  }

  /**
   * Only the match the reader stands on wears the "current" tone. Without dropping the old
   * one first, a second Enter left two orange marks behind — and a re-render lost the tone
   * altogether, because marks are rebuilt from text.
   */
  function markCurrent(row: any): void {
    for (const mark of Array.from(document.querySelectorAll('#diff mark.hit.cur'))) mark.classList.remove('cur')
    const mark = row ? row.querySelector('mark.hit') : null
    if (mark) mark.classList.add('cur')
  }

  /** The built row the current hit lives in, or null when it is not on screen. */
  function currentRow(): any {
    const hit = hits[cur]
    const section = hit ? state.sections.get(FK.worktree(hit.root, hit.path)) : null
    return section ? section.querySelector('tr[data-row="' + hit.id + '"]') : null
  }

  async function jump(step: number): Promise<void> {
    if (!hits.length) return
    const from = cur
    for (let i = 0; i < hits.length; i++) {
      cur = (cur + step + hits.length) % hits.length
      const hit = hits[cur]
      const key = FK.worktree(hit.root, hit.path)
      const section = state.sections.get(key)
      // A file the filter hides, or one showing a commit's rows, has no worktree row to land
      // on: the hit is real but not here, so walk on instead of scrolling nowhere.
      if (!section || section.style.display === 'none' || state.hist.get(key)?.commit) continue
      if (!isOpen(section)) setCollapsed(section, false, true)
      // The row may sit past the built slab; render slabs until it exists.
      const table = section.querySelector('table.split, table.inline')
      let row = section.querySelector('tr[data-row="' + hit.id + '"]')
      let guard = 0
      while (!row && table && table.__chunk && guard++ < 200) {
        table.__chunk()
        row = section.querySelector('tr[data-row="' + hit.id + '"]')
      }
      // Only the landing row needs its marks now: re-scanning every built cell per keystroke
      // is what the worker-side count was meant to spare.
      if (row) {
        markPanes(row.querySelectorAll('td.code'), q.trim().toLowerCase(), 20)
        markCurrent(row)
        row.scrollIntoView({ block: 'center' })
        $('scount').textContent = cur + 1 + '/' + hits.length
        return
      }
      // A hit whose row will not build (a stale id, an answer that never landed) is not a
      // landing: walk on, or the counter would claim a place the reader cannot see.
    }
    // Every hit is out of reach (a filtered list, or a stash view): the count stays honest.
    cur = from
  }

  return {
    query: () => q,
    /** The box's text; an empty query clears the marks without asking the worker. */
    set(value: string): void {
      q = value
    },
    apply,
    schedule,
    jump,
    /**
     * Marks live in the DOM, so a rebuilt section is plain text again. Re-marking the whole
     * diff on every render would cost a scan per keystroke's worth of cells; the row the
     * reader stands on is the one that has to keep its tone.
     */
    remark(): void {
      if (!hits.length) return
      const row = currentRow()
      if (!row) return
      markPanes(row.querySelectorAll('td.code'), q.trim().toLowerCase(), 20)
      markCurrent(row)
    },
    has: () => !!q.trim()
  }
}
