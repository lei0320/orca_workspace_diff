// The table of contents: a flat list by default, GitLens's folder tree when toggled. The tree's
// fold memory and the list it last drew are this module's own state; the panel asks for a
// render and for the toggle, and reads nothing else.
export type ListDeps = Record<string, any>

export function createList(deps: ListDeps) {
  const { $, el, L, state, FOLDER, CHEVRON, isViewed, fileKey, sectionOf, setCollapsed, isOpen, markActive } = deps as {
    $: (id: string) => any
    el: (tag: string, cls?: string | null, text?: string) => any
    L: Record<string, any>
    state: Record<string, any>
    FOLDER: string
    CHEVRON: string
    isViewed: (entry: any) => boolean
    fileKey: (entry: any) => string
    sectionOf: (entry: any) => any
    setCollapsed: (section: any, closed: boolean, quiet?: boolean) => void
    isOpen: (section: any) => boolean
    markActive: (key: string | null) => void
  }

  let tree = localStorage.getItem('wd-tree') === '1'
  let treeFold = readTreeFold()
  let listArgs: { files: any[]; multi: boolean } | null = null

// The table of contents: a flat list by default, GitLens's folder tree when toggled.
function render(files: any[], multi: boolean): void {
  listArgs = { files, multi }
  const box = $('files')
  box.textContent = ''
  if (!tree) {
    files.forEach((entry: any, index: number) => box.append(flatRow(entry, index, multi, 0, false)))
  } else {
    const roots = new Map()
    files.forEach((entry: any, index: number) => {
      const parts = (multi ? entry.repo + '/' + entry.file.path : entry.file.path).split('/')
      const name = parts.pop()
      let level = roots
      let prefix = ''
      for (const part of parts) {
        prefix = prefix ? prefix + '/' + part : part
        if (!level.has(part)) level.set(part, { dir: true, name: part, key: prefix, children: new Map() })
        level = level.get(part).children
      }
      level.set(name, { file: true, entry, index })
    })
    // A folder that no longer holds a change must not keep its fold key for good.
    const known = new Set()
    const markKeys = (nodes: Map<string, any>): void => {
      for (const node of nodes.values()) {
        if (!node.dir) continue
        known.add(node.key)
        markKeys(node.children)
      }
    }
    markKeys(roots)
    let dropped = false
    for (const key of treeFold) {
      if (known.has(key)) continue
      treeFold.delete(key)
      dropped = true
    }
    if (dropped) saveTreeFold()
    const walk = (nodes: Map<string, any>, depth: number): void => {
      const dirs = [...nodes.values()].filter((n) => n.dir).sort((a, b) => a.name.localeCompare(b.name))
      const leafs = [...nodes.values()].filter((n) => n.file).sort((a, b) => a.entry.file.path.localeCompare(b.entry.file.path))
      for (const node of dirs) {
        const closed = treeFold.has(node.key)
        box.append(folderRow(node, depth, closed))
        if (!closed) walk(node.children, depth + 1)
      }
      for (const node of leafs) box.append(flatRow(node.entry, node.index, multi, depth, true))
    }
    walk(roots, 0)
  }
  // The list is brand new: put the reader's place back on it.
  if (state.active) markActive(state.active)
}
function readTreeFold(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem('wd-treefold') || '[]')
    return new Set(Array.isArray(raw) ? raw.filter((key) => typeof key === 'string') : [])
  } catch (error) {
    return new Set()
  }
}

function saveTreeFold() {
  localStorage.setItem('wd-treefold', JSON.stringify([...treeFold]))
}

/** A folder row states what is inside it: files, and the change they add up to. */
function folderTotals(node: any): { files: number; adds: number; dels: number } {
  let files = 0
  let adds = 0
  let dels = 0
  for (const child of node.children.values()) {
    if (child.dir) {
      const inside = folderTotals(child)
      files += inside.files
      adds += inside.adds
      dels += inside.dels
    } else {
      files++
      adds += child.entry.file.additions
      dels += child.entry.file.deletions
    }
  }
  return { files, adds, dels }
}

function folderIcon() {
  const span = el('span', 'fic')
  span.innerHTML = FOLDER
  return span
}

function folderRow(node: any, depth: number, closed: boolean): any {
  const row = el('button', 'fgroup' + (closed ? ' closed' : ''))
  row.type = 'button'
  row.style.paddingLeft = 8 + depth * 14 + 'px'
  row.setAttribute('aria-expanded', String(!closed))
  const chev = el('span', 'chev')
  chev.innerHTML = CHEVRON
  const totals = folderTotals(node)
  row.append(
    chev,
    folderIcon(),
    el('span', 'gname', node.name),
    el('span', 'gcount', String(totals.files)),
    el('span', 'coarse add-count', '+' + totals.adds),
    el('span', 'coarse del-count', '−' + totals.dels)
  )
  row.title = L.treeFoldTip
  row.onclick = (event: any) => {
    // Shift takes the whole branch with it: one click closes every folder inside.
    const keys = []
    const collect = (at: any): void => {
      if (!at.dir) return
      keys.push(at.key)
      for (const child of at.children.values()) collect(child)
    }
    if (event.shiftKey) collect(node)
    else keys.push(node.key)
    for (const key of keys) closed ? treeFold.delete(key) : treeFold.add(key)
    saveTreeFold()
    if (listArgs) render(listArgs.files, listArgs.multi)
  }
  return row
}

function flatRow(entry: any, index: number, multi: boolean, depth: number, isTree: boolean): any {
  const row = el('button', 'frow')
  row.dataset.key = fileKey(entry)
  if (isViewed(entry)) row.classList.add('seen')
  if (depth) row.style.paddingLeft = 8 + depth * 14 + 'px'
  row.title = multi ? entry.repo + '/' + entry.file.path : entry.file.path
  const label = isTree ? entry.file.path.split('/').pop() : multi ? entry.repo + '/' + entry.file.path : entry.file.path
  row.append(el('span', 'badge st-' + entry.file.status, entry.file.status), el('span', 'label', label))
  // A binary file has no line counts: "+0 −0" would read as "nothing changed".
  if (entry.file.binary) row.append(el('span', 'bintag', L.binaryTag))
  else
    row.append(
      el('span', 'coarse add-count', '+' + entry.file.additions),
      el('span', 'coarse del-count', '−' + entry.file.deletions)
    )
  row.onclick = () => {
    const target = sectionOf(entry)
    if (!target) return
    // A row for a folded file opens it: scrolling to a closed section shows no code.
    if (!isOpen(target)) setCollapsed(target, false, true)
    target.scrollIntoView({ block: 'start' })
    markActive(row.dataset.key)
  }
  return row
}
  return {
    render,
    /** The toggle re-draws the contents only: sections stay where they are. */
    toggle(): boolean {
      tree = !tree
      localStorage.setItem('wd-tree', tree ? '1' : '0')
      $('treebtn').classList.toggle('on', tree)
      if (listArgs) render(listArgs.files, listArgs.multi)
      return tree
    },
    on: () => tree
  }
}
