/** The one motion language. Components use these tokens, never their own durations or curves. */
export const ease = {
  out: [0.16, 1, 0.3, 1] as const,
  inOut: [0.65, 0, 0.35, 1] as const,
}
export const spring = { type: 'spring', stiffness: 380, damping: 32 } as const
/** seconds, as motion expects */
export const dur = { micro: 0.14, ui: 0.24, panel: 0.42, scene: 0.9 }

/** list items mount one after another, 24 ms apart, and never more than 12 steps */
export const stagger = (i: number) => Math.min(i, 12) * 0.024

/** fade and rise, for a row or a card entering a list */
export const rise = (i = 0) => ({
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: dur.ui, ease: ease.out, delay: stagger(i) },
})
