# Design research: what the design rests on

Written on 13 Dec 2026, as a record of the principles behind the current design and where each comes from. It was not a study carried out before the build. Design choices were made on the real pages with the owner (see [DIRECTIONS.md](DIRECTIONS.md)). Nothing below quotes or copies another product's interface.

## How officers work, and what follows

| What an appraising officer does | What PRAMAAN does about it |
|---|---|
| Reads long tables on a large monitor, for hours | Dense tables with sticky headers, tabular figures and quiet colour. Colour is kept for severity and for what waits on a decision. |
| Works through findings one by one | Keyboard first: J and K to move, A and R to decide, U to undo, ⌘K to jump anywhere. |
| Must be able to defend every observation | One click from a finding to the highlighted page, cell or drawing region, its clause and its value. Machine output is marked "pending officer review" until someone decides. |
| Writes in English and Hindi | A Hindi switch for the frame, page titles and common labels. Findings and figures stay as the DPR states them. |
| Works on government machines, often without a graphics card | The 3-D appears only where the hardware can draw it. Every page works without it. |

## Patterns used, and where

- **Evidence next to the claim**, as document-AI review tools show citations: the evidence drawer on Observations, Drawings and Coverage.
- **A single primary action per screen**, as in mature operations software: Accept on a finding, Upload on the Inbox.
- **Command palette and workspaces** instead of one long menu: the shell (commit `8430b02`).
- **Scroll-told landing page**: one real finding followed from page to road (`/`).
- **Materials from the domain** instead of generic gradients: DESIGN.md v3.

## Anti-patterns avoided

- Gradient or glowing "AI" styling: rejected by the owner (v2).
- Colour alone for severity: each severity also has a word and a shape (see `/design-lab`).
- Empty half-pages on a wide monitor: pages fill the full width.
- Charts with two y-axes, and numbers on every point.
- Motion that delays reading: the hero text and buttons come before the 3-D.

## Accessibility

- **WCAG 2.2 AA:** contrast of text tokens and visible focus. On the landing page, Lighthouse scores accessibility 100 (see [LIGHTHOUSE.md](../LIGHTHOUSE.md)). The rest of the app has not been audited page by page.
- **Reduced motion:** honoured on the landing page and in page transitions.
- **Keyboard:** the officer workflow runs from the keyboard (J, K, A, R, U and ⌘K); not every control has been checked for keyboard reach.
- **Hindi:** the frame and labels are translated, set in the system's Devanagari fallback fonts.

## Sources consulted for the principles

- Government of India UX4G design system: accessibility and bilingual guidance.
- GOV.UK Design System: one thing per page, plain words.
- W3C WCAG 2.2: contrast, focus visible, target size.

These shaped the principles above. No layout or asset was taken from them.
