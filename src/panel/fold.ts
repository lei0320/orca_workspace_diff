// Which files are folded, in one place. Three questions used to have three homes — the
// section's DOM class, a `collapsed` set, and a `handFold` set — and every fold rule had to
// keep them in step by hand. The mark below is the answer; the class is an output of it.

export interface FoldMark {
  closed: boolean
  /** The reader folded or unfolded this file: their choice beats the Viewed auto-fold. */
  byHand: boolean
}

/** Only the parts of a section this store touches, so the rules can run without a frame. */
export interface FoldSection {
  dataset?: { key?: string }
  classList: { toggle(name: string, on: boolean): void }
  querySelector(sel: string): { setAttribute(name: string, value: string): void } | null
}

export interface Fold {
  isOpen(section: FoldSection): boolean
  byHand(key: string): boolean
  set(section: FoldSection, closed: boolean, byHand?: boolean): void
  /** A rebuilt section arrives as the reader left it, or folded when it is already read. */
  restore(section: FoldSection, viewed: boolean): void
  /** Files that left the diff lose their mark; a file that comes back arrives open. */
  prune(live: { has(key: string): boolean }): void
}

/** `changed` fires after a fold the reader made, so the all-files button can follow. */
export function createFold(changed: () => void = () => {}): Fold {
  const marks = new Map<string, FoldMark>()
  const keyOf = (section: FoldSection) => (section && section.dataset && section.dataset.key) || ''

  function paint(section: FoldSection, closed: boolean) {
    section.classList.toggle('collapsed', closed)
    const head = section.querySelector('.fhead')
    if (head) head.setAttribute('aria-expanded', String(!closed))
  }

  function store(key: string, closed: boolean, byHand: boolean) {
    const prev = marks.get(key)
    marks.set(key, { closed, byHand: byHand || !!(prev && prev.byHand) })
  }

  return {
    isOpen(section) {
      const mark = marks.get(keyOf(section))
      // A section no rule has touched yet is open, which is how sections are built.
      return mark ? !mark.closed : true
    },
    byHand(key) {
      const mark = marks.get(key)
      return !!(mark && mark.byHand)
    },
    set(section, closed, byHand = false) {
      const key = keyOf(section)
      if (key) store(key, closed, byHand)
      paint(section, closed)
      changed()
    },
    restore(section, viewed) {
      const key = keyOf(section)
      const mark = marks.get(key)
      const closed = mark ? mark.closed : viewed
      if (!mark && closed && key) store(key, true, false)
      paint(section, closed)
    },
    prune(live) {
      for (const key of marks.keys()) if (!live.has(key)) marks.delete(key)
    }
  }
}
