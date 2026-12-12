# Gravity Field 0.5 — Developer Experience acceptance

Branch: `feature/developer-experience-0.5`. Base: 0.4 merged to main
(`27c46086874ad05941f3cb8b6c0f167f31250ae9`). QuietMix, npm registry and
publishing state of GitHub releases are outside this update.

| Stage | Implemented | Verified / boundary |
| --- | --- | --- |
| SDK | Standalone ESM/TypeScript, React entry, thin native host examples | Offline local tarball install, strict NodeNext TypeScript, React StrictMode lifecycle and interactive WebGL2 Vanilla example. Electron, Tauri and WebView2 host examples were not run in their native runtimes. |
| Desktop | Windows 11 capture probe with explicit system picker, DirectComposition/D3D11 and per-monitor mapping | x64 PE cross-built twice identically, tests of geometry/safe fallback and shader tooling, portable archive and checksums. No real Windows run, GPU timing, DPI matrix or game/exclusive fullscreen acceptance. |
| Developer tools | Inspector with geometry and DOM hit areas, export, opt-in Haptics | Chromium interaction tests. Vibration was tested with an explicit browser stub, not on physical hardware. |
| Themes / tiers | Global/scoped themes, WebGL layer styling, signed capability verifier and local preview | Pixel comparison in WebGL2, Canvas2D fallback and Static, rejection of invalid/expired/untrusted claims. No payments, license service or prices. |
| Particles | One optional instanced WebGL2 pass, motion/contact/audio input, static/fallback policy | Unit tests, real WebGL2 pixels and resource teardown; no particles in Canvas2D/Static. |
| Portal / catalog | RU/EN portal, SDK playground, 12 vetted local presets, Studio import | Interactive browser checks at desktop/mobile sizes, valid exported JSON and Studio import; no submissions, accounts or public storefront. |
| Native Studio experience | Shared optical chrome, Gravity Idle, magnetic tabs/dock, elastic controls, context menu, panels with docking and resize, timeline zoom/pan + keyframe edit, accessible overlays and separate materials | Dedicated Chromium flow and legacy Studio workflows (fallback, themes, local audio, history, file formats). Narrow-layout and reduced-motion checks use emulation, not a physical phone. |

## Frame diagnostics

The top toolbar reports successful frames of the preview canvas per second.
**Редактор → Измерить частоту…** samples foreground RAF cadence separately and
reads recent engine and renderer rates. If a stage is idle or sample duration
too short, rates are intentionally shown as unavailable/idle, not extrapolated.
One engine cycle can submit zero renders; one render can result in several
WebGL draw calls. None of those counters observes compositor presentation or
the physical panel scan-out. The 120 FPS seen on the user's phone for 0.4 is
not a controlled before/after result: the previous number came from engine
callback intervals. The virtual-clock 60/90/120/144 tests validate scheduling
and time integration, not the physical refresh or latency of those displays.

**Isolated particle test (software WebGL2):** Chromium/ANGLE SwiftShader, the
same two surfaces at 720×460, 32 particles enabled. Two trials per mode:
off 59.01–60.00 submissions/s (p95 16.8 ms), on 60.00 submissions/s (p95 16.7 ms).
This light optical workload is not a full-Studio benchmark or hardware proof.

Hardware-backed numbers and native Windows behavior were not verified.
No blanket “60–120 FPS” guarantee is made. See [0.4 software stress limits](OPTICAL-PERFORMANCE.md)
for workloads and methodology of the previous release.

## Reproduce

```sh
npm test
npm run build
npm pack --dry-run
npm run test:studio
npm run test:studio05
npm run test:browser
npm run test:desktop
npm run test:idle
npm run test:themes
npm run test:developer
npm run test:particles
npm run test:portal
npm run test:sdk
```

Browser suites require Playwright and Chromium (or `CHROMIUM_PATH`).
Use `GF_STUDIO_BENCH=results.json npm run test:studio05` for the integrated
moving-surface and ripple workload. Run without other browser load where
possible. The native instructions and license boundary are covered in
[Desktop](DESKTOP-05.md) and [licenses](LICENSES-05.md).

## Integrated Studio measurements

Real Chromium 158, ANGLE SwiftShader; both editor and preview instantiated.
One measured interval of approximately 4.2 seconds per viewport. The workload
moves two lenses, emits repeated ripples and enables bounded particles,
with adaptive preview quality left on. Results are not a physical mobile run.

| Viewport | Browser RAF/s | Preview engine cycles/s | Preview WebGL submissions/s | RAF interval p95 | CPU submit p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1280×850 (Eco) | 56.7 | 28.9 | 28.9 | 16.8 ms | 16.0 ms |
| 390×790 (Balanced) | 55.0 | 54.7 | 54.7 | 33.3 ms | 20.6 ms |

Eco intentionally caps the preview near 30. Neither row establishes 60 on
hardware; the panel output refresh is unknown. A layer/particle microbenchmark
and this complete application workload measure different things.
[Raw software results](studio-perf-software.json). The Studio teardown
check released all 18 tracked WebGL allocations from both surfaces; this
is a scoped lifecycle check, not a long-duration heap soak. The existing
desktop idle scenario added zero renderer frames or GL draws at rest.

Combined Node checks: **104 passed**. Hallmark source check reported no
failures after token/spacing lint. Two advisory heuristics refer to the icon-only
history actions (not primary) and pill-shaped slider/thumb/tab affordances.
The visual fallback was reviewed in actual Playwright Chromium; Hallmark's
optional Puppeteer render helper was absent in the workspace.
