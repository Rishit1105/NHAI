---
name: PRAMAAN
description: DPR appraisal and corridor twin for NHAI reviewing officers, set as a Measurement Book.
colors:
  paper: "#f3f5f2"
  rail-paper: "#e8ebe6"
  sheet: "#ffffff"
  sheet-2: "#f8f9f7"
  rule: "#dfe3de"
  rule-2: "#cbd1ca"
  row-rule: "#eceeea"
  ink: "#18212d"
  ink-2: "#3f4b5a"
  ink-3: "#66717e"
  ink-4: "#8b95a0"
  register-blue: "#2c5c9a"
  register-blue-deep: "#244d82"
  register-tint: "#e6edf6"
  register-wash: "#f1f5fa"
  margin-rose: "#d4877d"
  stamp-violet: "#5b3fa8"
  stamp-violet-deep: "#4b3290"
  stamp-tint: "#eee9f8"
  critical: "#b3261e"
  critical-tint: "#fbe9e7"
  major: "#e8710a"
  major-ink: "#a8500a"
  major-tint: "#fdf0e3"
  minor: "#b88a00"
  minor-tint: "#fbf4dc"
  advisory: "#3d74b8"
  advisory-tint: "#e8f0fa"
  ok: "#1e8c6e"
  ok-tint: "#e3f3ee"
  series-2: "#d2782a"
  sim-ink: "#7a5a12"
  sim-tint: "#fbf3dc"
  sim-rule: "#ecdca9"
  evidence-highlight: "#ffe9a8"
  evidence-outline: "#e0a100"
typography:
  headline:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    letterSpacing: "-0.01em"
    fontFeature: "\"tnum\" 1, \"cv01\" 1"
  figure:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "\"tnum\" 1"
  title:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 650
    letterSpacing: "-0.005em"
  body:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.6
    fontFeature: "\"tnum\" 1, \"cv01\" 1"
  control:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
  label:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11.5px"
    fontWeight: 500
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.92em"
    letterSpacing: "-0.01em"
    fontFeature: "\"tnum\" 1"
rounded:
  xs: "5px"
  sm: "6px"
  md: "7px"
  panel: "10px"
  pill: "999px"
spacing:
  row-y: "7px"
  cell-x: "10px"
  panel-y: "12px"
  panel-x: "16px"
  gap: "12px"
  section: "16px"
  margin-gutter: "62px"
components:
  button:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "32px"
  button-hover:
    backgroundColor: "{colors.sheet-2}"
  button-primary:
    backgroundColor: "{colors.register-blue}"
    textColor: "{colors.sheet}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "32px"
  button-primary-hover:
    backgroundColor: "{colors.register-blue-deep}"
  button-stamp:
    backgroundColor: "{colors.stamp-violet}"
    textColor: "{colors.sheet}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "32px"
  button-stamp-hover:
    backgroundColor: "{colors.stamp-violet-deep}"
  button-ghost-hover:
    backgroundColor: "{colors.register-wash}"
    textColor: "{colors.ink}"
  button-sm:
    rounded: "{rounded.sm}"
    padding: "0 9px"
    height: "26px"
  field:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "32px"
  chip:
    backgroundColor: "{colors.sheet-2}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.pill}"
    padding: "0 8px"
    height: "22px"
  sim-tag:
    backgroundColor: "{colors.sim-tint}"
    textColor: "{colors.sim-ink}"
    rounded: "{rounded.xs}"
    padding: "1px 6px"
  panel:
    backgroundColor: "{colors.sheet}"
    rounded: "{rounded.panel}"
  table-header:
    backgroundColor: "{colors.sheet-2}"
    textColor: "{colors.ink-3}"
    padding: "7px 10px"
  table-row-selected:
    backgroundColor: "{colors.register-tint}"
  nav-item-active:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "32px"
---

# Design System: PRAMAAN

## Overview

**Creative North Star: "The Measurement Book"**

Review is kept the way the PWD keeps a Measurement Book: the machine records entries, the officer test-checks them. Every screen is a page of that book. Cool government paper (green-grey white, never cream) carries blue-black ink; a thin rose double rule runs down the margin of every register; one violet ink is kept for the officer's hand alone. The 3-D corridor twin sits on that paper like a plate bound into the book, not as a dark hero.

The system is dense and desk-bound: built for a reviewing officer on a large monitor reading hundreds of findings, so type is small (11.5 to 13.5px), tables are tight (7px rows), and structure is drawn with 1px hairlines instead of shadows. Colour is allocated by job, not by mood: register blue means selection and links, violet means an officer decision, the four severity hues mean severity and nothing else. Measurements are exact and tabular everywhere; chainages and cell references are set in a mono so they read as measurements, not prose.

The surface refuses the category's grey-card admin dashboard with a dark 3-D hero.

**Key Characteristics:**
- Cool paper ground (#f3f5f2) under a white top bar; white sheets for content.
- 1px hairline panels at 10px radius; no decorative shadow on resting surfaces.
- Rose margin double rule down register rows, with the severity glyph sitting in the margin column.
- Violet ink only for officer decisions: the TEST-CHECKED stamp, the Accept action, decided-status text and tallies.
- Severity always encoded twice: colour plus shape glyph (octagon, triangle, diamond, circle).
- Public Sans with tabular numerals for all UI; JetBrains Mono for chainages, rule IDs, cell references and sheet cells.
- Anything simulated or parametric carries the amber "simulated" tag.

## Colors

A cool, low-chroma paper-and-ink palette with three reserved inks (register blue, margin rose, stamp violet) and a strict four-step severity scale.

### Primary
- **Register Blue** (register-blue): the working accent. Primary buttons, links, nav icons, focus ring (2px outline, 2px offset), text caret, selected chainage window, S-curve actual line. Deepens to Register Blue Deep on hover. Register Tint fills a selected table/register row; Register Wash is the universal hover fill for rows, ghost buttons and inline evidence links.

### Secondary
- **Stamp Violet** (stamp-violet): the officer's ink. The TEST-CHECKED stamp, the Accept button, decided-status text ("Accepted · Reviewing Officer"), the officer avatar, and the audit-trail bullets of decided actions. Stamp Tint backs officer-related tallies and the avatar.

### Tertiary
- **Margin Rose** (margin-rose): the book's printed ruling. Used only as the 1px double rule (at 46px and 50px) down register rows. Never text, never fill.

### Severity (status)
- **Critical** (critical), **Major** (major), **Minor** (minor), **Advisory** (advisory), each with a pale tint for badge backgrounds. **Major Ink** (major-ink) is the text shade of Major orange: Major orange itself is too light for text on paper, so any orange words (for example a negative progress variance) use Major Ink.
- **OK Green** (ok): passed checks, positive variance, spreadsheet-source icons.

### Neutral
- **Government Paper** (paper): app ground and scrollbar track border.
- **Rail Paper** (rail-paper): retired with the left rail; kept in the token set for quiet tonal fills.
- **Sheet** (sheet) and **Sheet 2** (sheet-2): panels, top bar, inputs; Sheet 2 is table headers, chip fill and secondary strips.
- **Rule** (rule) and **Rule 2** (rule-2): hairlines for panels and dividers; Rule 2 for control borders. **Row Rule** (row-rule) separates rows inside a panel.
- **Ink** (ink), **Ink 2** (ink-2), **Ink 3** (ink-3): primary text, body/secondary text, labels and meta. **Ink 4** (ink-4) is non-text only: dashed planned-curve strokes, axis ticks, bullet dots.
- **Simulated Amber** (sim-ink on sim-tint, sim-rule border): the simulated/parametric tag.
- **Evidence Highlight** (evidence-highlight with evidence-outline): the highlighted cell in a workbook evidence window; a paler #fff6d9 backs the extracted-row strip.

### Named Rules
**The One Ink, One Job Rule.** Violet is the officer's ink and appears only where an officer has decided, or where those decisions are counted. A machine finding, a pending state or a generic accent is never violet.

**The Lightest Ink Rule.** Ink 3 (#66717e) is the lightest colour any text may take. Ink 4 never sets words, including chart axis labels.

**The Orange Has Two Shades Rule.** Major orange (#e8710a) is for glyphs, bars and fills; Major Ink (#a8500a) is for orange text.

## Typography

**Display Font:** none; the system has no display face.
**Body Font:** Public Sans (with ui-sans-serif, system-ui)
**Label/Mono Font:** JetBrains Mono (with ui-monospace)

**Character:** A plain government sans set small and exact, with tabular figures turned on at the root (`"tnum" 1, "cv01" 1`) so every number aligns; a narrow mono marks anything that is a measurement or reference.

### Hierarchy
- **Headline** (600, 20px, -0.01em): page titles ("Corridor overview"); the register pane title steps down to 17px.
- **Figure** (600, 28px, line-height 1, -0.02em, tabular): the single headline count on the dashboard register. Secondary figures run 17 to 20px; stat tiles 18px.
- **Title** (650, 13.5px, -0.005em): panel titles in the panel head, drawer titles.
- **Body** (400, 12.5px, ~1.6): page intros, register titles (500), table cells. Panel copy caps around 860px wide.
- **Control** (600, 13px; 12px small): buttons, nav items (13px, 600 when active).
- **Label** (500, 11.5px, Ink 3): field labels, stat labels, table headers (600), meta lines (11px). Sentence case; no tracking, no uppercase.
- **Mono** (0.92em of context, -0.01em, tabular): chainages such as 138+690, rule IDs (TEC-10), sheet!cell references, page refs (p.31), roman requirement tags, workbook windows (11.5px).

### Named Rules
**The Measurement Rule.** Chainages, cell references, rule IDs and sheet cells are JetBrains Mono; every other word, including numbers in prose and stats, is Public Sans with tabular numerals.

**The Sentence Case Rule.** Group labels and headers are sentence case at 11 to 11.5px in Ink 3. Uppercase and letter-spacing exist only inside the stamp artwork.

## Layout

App shell: a 56px top navigation bar over a main area that scrolls independently (body overflow hidden). Page changes fade and rise 8px (0.32 s, expo-out). No side rail.

Pages sit in a max 1680px container with 20px side and 16px top padding. Overview fits one 900px-tall screen: title line, then the twin (100vh − 392px, min 440px) beside a 320px rail (on-site counters, live site feed or the selected finding), then the pipeline band. DPR review and Live site follow the same one-screen rule; anything longer moves into a sheet or a tab. The observation register is a three-pane reading layout: register list, evidence viewer, detail and test-check column.

Rhythm is tight and consistent: panel head 12px by 16px, panel body 12px by 16px, table cells 7px by 10px, gaps 12px within a column and 16px between grid areas. Register rows indent 62px so the margin rule and glyph column sit to their left.

## Elevation & Depth

Flat by default: depth is tonal (paper, sheet) and drawn with 1px hairlines. Shadows appear only where something genuinely floats above other content.

### Shadow Vocabulary
- **Lifted tab** (`box-shadow: 0 1px 2px rgba(24,33,45,0.06)`): the active evidence tab.
- **HUD float** (`box-shadow: 0 2px 10px rgba(24,33,45,0.08)`): twin overlays (title card, tool bar, layer legend) over the 3-D scene, on 92% sheet with a 2px backdrop blur.
- **Tooltip** (`box-shadow: 0 6px 20px rgba(24,33,45,0.14)`): twin pin tooltips.
- **Page plate** (`box-shadow: 0 4px 18px rgba(24,33,45,0.12)`): rendered DPR page or workbook window sitting on the evidence well (#e9ece8).
- **Drawer** (`box-shadow: -12px 0 40px rgba(24,33,45,0.14)`): the source-evidence drawer from the right, over an ink/15 scrim.
- **Field focus** (`box-shadow: 0 0 0 3px #2c5c9a22`): input focus halo with a Register Blue border.

### Named Rules
**The Hairline Rule.** Resting panels, cards and tables have a 1px Rule border and no shadow. A shadow means "floating over something", never "important".

## Shapes

Gently rounded, never soft: controls 7px (6px small), panels 10px, HUD overlays 8px, sim tag 5px, tags and requirement badges 6px. Chips and count badges are full pills. The severity glyphs are the system's only geometric vocabulary: octagon (Critical), triangle (Major), diamond (Minor), circle (Advisory), 9 to 12px. The stamp is a double-ruled rounded rectangle (9px outer, 5px inner) rotated -6 degrees.

## Components

### Buttons
Plain, firm and compact.
- **Shape:** gently rounded (7px), 32px tall, 12px side padding; small variant 26px, 9px padding, 6px radius.
- **Default:** Sheet fill, Rule 2 border, Ink text, 13px 600; hover moves to Sheet 2 with a darker border (#b6bdb5).
- **Primary:** Register Blue fill and border, white text; hover Register Blue Deep. One per view, for the next step ("Open observation register").
- **Stamp:** Stamp Violet fill, white text; hover #4b3290. Only for officer decisions (Accept).
- **Ghost:** transparent; hover Register Wash. Used for icon actions (menu, close).
- **Transitions:** background, border and colour at 150ms. Disabled at 50% opacity.

### Chips
- **Style:** full pill, 22px, Sheet 2 fill, Rule border, Ink 2 text at 11.5px 600. Used for corridor facts in the top bar (lanes, mode, chainage span).
- **Simulated tag:** a separate, squarer label (5px radius) in Simulated Amber, 10.5px 600, attached to every simulated or parametric figure, feed or layer.

### Cards / Containers (panel)
- **Corner Style:** 10px.
- **Background:** Sheet.
- **Shadow Strategy:** none (see The Hairline Rule).
- **Border:** 1px Rule.
- **Internal Padding:** panel head 12px by 16px with a Rule bottom border, holding a Title and right-aligned meta in Ink 3 or a sim tag; body 12px by 16px.

### Inputs / Fields
- **Style:** 32px, Sheet fill, Rule 2 border, 7px radius, 10px padding, 13px Ink; selects share the style.
- **Focus:** Register Blue border with a 3px translucent blue halo; global focus-visible is a 2px Register Blue outline at 2px offset.

### Tables
- **Style:** 12.5px cells in Ink 2 with 7px by 10px padding and Row Rule separators; sticky Sheet 2 header in 11.5px 600 Ink 3. Numeric columns right-aligned and tabular.
- **States:** row hover Register Wash; selected row Register Tint.

### Navigation
- **Top bar:** a single 56px white bar: brand mark (an NH kilometre stone on Register Blue) and wordmark, six text tabs (Overview, DPR review, Observations, Live site, Corridors, Reports) and a More menu (Code library, Accuracy), then the simulation day and weather (2xl and up), the corridor selector and the officer avatar.
- **States:** tab text Ink 2, hover Ink; the active tab is Ink 600 with a 2.5px Register Blue underline that slides between tabs (motion layoutId spring, stiffness 520, damping 40). The Observations tab carries a pending count pill in Register Tint.
- **Mobile:** below 1024px the tabs become a horizontally scrolling second row under the brand.

### Review Stepper (signature)
DPR review is five numbered steps in one bordered strip (the order is the pipeline, so the numbers carry meaning): Read & extract, Engineering checks, Schedule cross-check, Completeness, Cost & BOQ. Each step fills one screen with three sheets: the problem and what PRAMAAN does, three counters and the Full analysis / Next actions; what was checked (rule bars filling from zero, staggered); and the most serious findings. Full analysis opens the detailed page in a right sheet (min(1280px, 96vw)), so depth is on demand and the step stays readable.

### Pipeline Band (signature)
Overview closes with a seven-node track from Read to Build tracking. The Register Blue track fills to the active node; the active node wears a soft ring; a Problem → PRAMAAN line below crossfades. It advances every 4.8 s and holds while hovered.

### Observation Register (signature)
Each row is a page line of the book: the rose double rule at 46px and 50px, the severity glyph centred in the 46px margin column, then severity word, mono rule ID and chainage, a 12.5px title, and a meta line (status, source document). Pending rows say "awaiting test-check" in Ink 3; decided rows state the decision in Stamp Violet. The same row form rules the dashboard's register list.

### TEST-CHECKED Stamp (signature)
The officer's rubber stamp in Stamp Violet: double-ruled rounded rectangle, "TEST-CHECKED" (10px, 700, 2.4 tracking), the decision word (21px, 800; 17px for long words), register serial and "RO · date" in mono, with a fractal-noise ink filter. It presses on with a spring (from 1.7 scale, -14 degrees, blurred, to 1, -6 degrees; stiffness 520, damping 24).

### Evidence Viewer
Source tabs (PDF icon in Critical, workbook icon in OK Green, mono page or cell ref), a breadcrumb line, the extracted row in mono on pale yellow, then the page plate or workbook window on a #e9ece8 well. The target cell is Evidence Highlight with a 2px amber outline. Any value in the app can open it through a dotted-underline inline link with a mono page or cell suffix.

### Chainage Strip and Twin HUD
Twin overlays are 92% sheet cards with HUD float shadow. Pavement layers use a shared earth-to-bitumen ramp in both the twin legend and the strip (Stripped #8c6e4c, Fill #997852, Subgrade #b09169, GSB #9e998f, WMM #85827d, DBM #38393c, BC #292a2d). The strip draws marks at true chainage length, shows the in-view window in Register Blue with mono guide words naming its first and last chainage, and ticks findings in severity colours.

## Do's and Don'ts

### Do:
- **Do** pair every severity colour with its glyph (octagon, triangle, diamond, circle) and, where space allows, its word.
- **Do** set chainages, rule IDs, page refs and sheet cells in JetBrains Mono, and every number elsewhere with tabular numerals.
- **Do** rule register lists with the rose margin double rule and put the severity glyph in the margin column.
- **Do** attach the simulated tag to every simulated or parametric figure, feed and layout.
- **Do** build structure with 1px Rule hairlines on Sheet panels at 10px radius.
- **Do** use Major Ink (#a8500a) for orange text and Ink 3 (#66717e) as the lightest text.
- **Do** wrap the unlayered component classes (button, chip, field) in a span when a Tailwind display or padding utility must win, or use the `!` modifier: these classes sit outside Tailwind's layers and beat utilities for display and padding.

### Don't:
- **Don't** use Stamp Violet for anything that is not an officer decision or its tally.
- **Don't** set text in Ink 4 (#8b95a0); keep it for strokes, ticks and bullets.
- **Don't** use cream or warm paper; the ground is cool green-grey (#f3f5f2).
- **Don't** add shadows to resting panels or use a shadow to signal importance.
- **Don't** put the 3-D twin on a dark hero ground or inside grey admin cards; it sits on paper as a plate.
- **Don't** use Margin Rose as text or fill.
- **Don't** add uppercase tracked labels or eyebrows above titles; labels are sentence case in Ink 3.

## v2 palette and navigation (10 Dec 2026)

The owner asked for a new colour scheme and a quicker way to reach features. The theme stays light.

- **Palette: highway signs.** Paper `#f3f5f8`, sheet `#ffffff`, navy ink `#0f1d33`, NH blue `#1554c0` for links, selection and the primary action, km-stone saffron `#f08c00` for anything live, stamp violet `#6a3fc1` for officer decisions only. Severity colours are unchanged in meaning and always come with a glyph and a label. Corners are rounded (6–10 px) and panels carry a soft shadow instead of the old drawing-sheet square edge.
- **Navigation: six workspaces.** A rail of icons (Inbox, Review, Observations, Rules, Report, Twin, plus Beyond the brief) and a panel listing only the pages of the workspace in use, each with a one-line description, so nothing needs scrolling.
- **All features (`/features`).** Every page as a card, searchable, and filterable by the five areas of the problem statement. ⌘K still jumps to any page, corridor or finding.

## v3 "Road materials" (10 Dec 2026, replaces the v2 colours)

The owner rejected v2's gradients as looking machine-made. v3 follows the owner's own design systems (Constella v4 "Stone & Gold"): realistic materials, one accent, no purple-pink gradients, no glow. Here the materials are the highway's own.

- **Canvas**: warm stone `#f6f4ef`, white sheets, warm rules `#e7e2d8`. Ink is asphalt `#1c1917`.
- **Rail**: asphalt black with a faint grain. The active workspace has a km-stone yellow tick and icon.
- **Accent**: NH signboard green `#0b6b3a` for links, selection and the primary action. Km-stone yellow `#f2b705` for anything live or awaiting a decision.
- **Header**: a dashed yellow lane marking along its bottom edge. Dashed `.lane` lines divide panels.
- **Labels**: mono, uppercase, tracked (`.label`). Figures are mono and tabular.
- **Type**: DM Sans Variable (OFL, via @fontsource) with JetBrains Mono.
- **Layout**: pages use the full width of the window.
- **Do not**: gradients as fills, coloured glows, per-workspace rainbow colours, or glass on dense text.
