# Visual directions

PRAMAAN's look went through three directions. This records each one and why it was kept or dropped. The live system is [DESIGN.md](../../DESIGN.md) (v3); the components are shown in both themes at `/design-lab` in the app.

The master plan asked for three rendered mock routes (`/design-lab/:direction`) before choosing. That is not how it went. Each direction was built on the real pages, and the owner judged it there. So the mocks were never built, and only the chosen direction exists in the code. The earlier ones survive in git history at the commits named below.

## 1. Measurement Book (v1, 6 Dec 2026)

- **Mood:** a government measurement book: ruled paper, register-blue ink, a violet "test-checked" stamp. Calm, dense and official.
- **Palette:** paper `#f3f5f2`, ink `#18212d`, register blue `#2c5c9a`, stamp violet `#5b3fa8`. Severity colours run from Critical red to Advisory blue.
- **Type:** Public Sans with JetBrains Mono.
- **Motion:** almost none.
- **Kept:** severity colour semantics, tabular figures, evidence highlighting, dense tables for officers, the stamp for officer decisions.
- **Dropped:** too plain to stand out to judges in the first ten seconds; the owner called plain white boring.
- **Where:** commit `e30986d`, and [DESIGN_v1.md](DESIGN_v1.md).

## 2. Highway signs with workspace colours (v2, 9–10 Dec 2026)

- **Mood:** a highway-sign palette on a light ground. Each workspace has its own colour, with a night rail and gradient headings.
- **Kept:** the six-workspace navigation (commit `8430b02`), one large heading and ruled figures per page (`3b6f1d9`).
- **Dropped:** the owner rejected the purple-pink gradients and glows as looking machine-made.
- **Where:** commits `7af4b6a` and `5da1ffc`.

## 3. Road materials (v3, 10 Dec 2026), chosen

- **Mood:** the highway's own materials, following the owner's own design systems (Constella "Stone & Gold"). It should look like a real domain product, not a template.
- **Palette:**
  - warm stone canvas `#f6f4ef`
  - asphalt ink `#1c1917`
  - NH signboard green `#0b6b3a` as the one accent
  - km-stone yellow `#f2b705` for anything live or awaiting a decision
  - a dashed lane marking under the header
  - severity colours unchanged
- **Type:** DM Sans with JetBrains Mono; mono uppercase labels.
- **Motion:** short and functional: page transitions, the stamp landing on a decision, a scroll-told hero. Everything respects reduced motion.
- **Rules:** no gradients or glows, and every page uses the full width.
- **Where:** commit `e5b1cae` onwards; [DESIGN.md](../../DESIGN.md) section "v3 Road materials".
