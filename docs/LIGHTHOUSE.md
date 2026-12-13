# Landing page: Lighthouse

Measured on 13 Dec 2026 with Lighthouse 12.8.2 in headless Chrome on the development Mac, against the production build (`npm run build`, then `npx vite preview`). The master plan's targets are performance ≥ 80, accessibility ≥ 95 and a largest contentful paint under 2.5 s on a mid laptop.

| Profile | Performance | Accessibility | Best practices | SEO | Largest contentful paint | Total blocking time | Layout shift |
|---|--:|--:|--:|--:|--:|--:|--:|
| Desktop (Lighthouse desktop preset) | 79 | 100 | 100 | 100 | 0.7 s | 430 ms | 0.001 |
| Phone (default: slow 4G, 4× slower CPU) | 60 | 100 | 100 | 100 | 2.9 s | 3,230 ms | 0 |

**What holds performance back.** The 3-D road in the hero. It is now loaded only after the page has loaded and gone idle, so the heading and buttons are usable first (desktop paint 0.7 s), but parsing the 3-D engine still blocks the main thread for a moment, and Lighthouse counts that. Before this change the phone score was 27, with 30 s of blocking time.

**Low-end machines.** A browser that renders WebGL in software (SwiftShader, llvmpipe), asks to save data, or reports under 4 GB of memory gets no 3-D: the hero keeps its plain background and says the 3-D view needs a graphics card. With reduced motion turned on, the hero holds its first shot.

Desktop performance is one point short of the target. Phones are not the officers' tool, but the score is recorded as measured.

Re-run:

```bash
cd frontend && npm run build && npx vite preview --port 4173
npx lighthouse@12 http://localhost:4173/ --preset=desktop --only-categories=performance,accessibility,best-practices,seo
```
