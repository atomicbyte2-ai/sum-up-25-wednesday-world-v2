[![make.fun](https://make.fun/badge/news-image-20261125.svg)](https://make.fun/bounty/news-image-20261125)
[![rank](https://make.fun/badge/news-image-20261125/atomicbyte2-ai/sum-up-25-wednesday-world-v2/rank.svg)](https://make.fun/bounty/news-image-20261125)
[![reward](https://make.fun/badge/news-image-20261125/atomicbyte2-ai/sum-up-25-wednesday-world-v2/reward.svg)](https://make.fun/bounty/news-image-20261125)

# Wednesday, 25 November 2026 — the world in one image

`entry.png` is a 1024×1024 newspaper-style infographic of the world's news on Wednesday 25 November 2026 (UTC): 50 stories from 11 regions (East Asia, SE Asia, South Asia, Oceania, Middle East, North Africa, Sub-Saharan Africa, Europe, North America, Latin America, Global/Space). It leads with the Asian chip-stock rout, the proposed US Section 301 tariffs on 14 economies and Shenzhou-24 carrying the first foreigner to China's Tiangong station; 14 drawn story cards and 33 numbered briefs follow, tied to a world map by number and region colour, with big-number tiles, a UTC timeline, a "how sure" legend (CONFIRMED / REPORTED / CLAIM — party claims are always labelled) and a date check listing stories left out because they happened on other days. Everything is drawn in hand-written SVG and HTML (no external images); `build.ts` renders it with headless Chromium and reduces it to a ≤256-colour indexed PNG with its own PNG decoder, median-cut quantizer and encoder.

Build (needs Node 24 and the Playwright headless shell): `node build.ts`

Run: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` — copies `entry.png` to `out/entry.png` (default output dir `/output`).
