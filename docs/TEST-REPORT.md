# Gravity Field 0.2 · Проверка / Test report

**2026-12-12 · Linux x64 · Node 24.24.0 · Playwright 1.65.1 · headless Chromium 158.0.8127.0.** WebGL2 ran via ANGLE, Vulkan, SwiftShader (software rendering).

**RU.** Прошли 20 модульных тестов и 11 браузерных сценариев. Результаты ниже относятся к локальному коду, а не к производительности телефона или дискретной видеокарты. Проверка микрофона использовала искусственный сигнал. Физический микрофон не включали.

**EN.** 20 unit tests and 11 browser scenarios passed on the local checkout. The Web Audio scenario ran separately from the other ten. No physical microphone was accessed. The FPS figures below do not predict phone or discrete GPU performance.

## Производительность / Frame sample

| Requested | Effective, start → end | Frames | Measured ms | Frames/s |
| --- | --- | ---: | ---: | ---: |
| Auto | Balanced → Balanced | 63 | 2002 | 31.47 |
| Balanced | Balanced → Balanced | 69 | 2000 | 34.50 |
| Eco | Eco → Eco | 55 | 2000 | 27.50 |
| Static | Static → Static | 0 | 2003 | 0 |
| Ultra | Ultra → Ultra | 60 | 2000 | 30.00 |

**RU.** Сцена 640 × 400 CSS-пикселей, DPR 1, три круга диаметром 135 px. Синтетический уровень 0,55 поддерживал волны. Для каждого режима после 650 мс прогрева считали прирост `stats.frames` за интервал примерно 2 с. В Static разовая отрисовка прошла до замера. В отдельной проверке при покое и за пределами экрана движок не рисовал кадры в течение двух интервалов по 350 мс.

**EN.** One short sample per mode, in order, same engine and three 135 px circles at 640 × 400 CSS px, DPR 1. A constant synthetic level of 0.55 kept ripples active. After 650 ms warm-up per mode, frames/s = change in engine frame count divided by elapsed wall time. Static painted on invalidation before measurement. Counts are engine updates, **not** screen presentation timestamps, driver timings, energy measurements, or minimum guarantees. Auto used the same quality as Balanced; their different rates reflect run-to-run variability. The adaptive test used synthetic 40 ms frame intervals outside this benchmark. At DPR 1, Ultra and Balanced do not reach their different resolution caps. The table shows the standalone rerun with Ultra added. The earlier integrated pass recorded Auto 37.98, Balanced 31.50, Eco 27.50 and Static 0 frames/s.

## Что проверено / Coverage

- **Unit tests.** Spring stability and settling, timestep variation, bounds and geometry, contact groups, kick transfer, pressure, drag and release, rotation and polygon interpolation, waves, material interpolation and automatic quality hysteresis.
- **Optics.** Linked the untouched shader pair and the 0.2 specialization. Rendered two 100 px circles with a 10 px gap over a striped texture at 260 × 140. Center alpha (0–255): 32 with no merge, 228 with full same-group merge, 32 with separate groups. Relative to the bridge, adding a ripple changed 20,898 channel samples by more than four levels; disabling refraction changed 38,197. These are differences, not a physical accuracy score.
- **Lifecycle.** An 80 px move settled within 0.5 px. Merge took intermediate values before reaching 0.91. No more frames during separate 350 ms idle and offscreen windows. After detach, double destroy and a second mount/destroy, all four shaders, two programs, four textures and two buffers had matching WebGL delete calls. Checked injected canvases and surface state were removed. This measures API calls, not actual GPU memory reclamation.
- **Lab.** Desktop 1440 × 900: drag, reset, pulse, join/separate, three presets, four parameter inputs, both themes, all quality selections, switch, range, waveform navigation, polygon control, menu selection and Escape, native modal focus/return, copied code and JSON download. Ran the generated snippet with the unpublished module name mapped to the local entry point.
- **Mobile.** Chromium touch emulation at 390 × 844 and 320 × 844, DPR 1. Exercised gallery controls, dialogs and material selection; checked document horizontal overflow. Not physical Android or iOS.
- **Resilience.** Refused WebGL context creation in a separate page and exercised the fallback gallery. In reduced motion, checked Static mode, disabled dynamic controls and absence of additional GL draws during a 350 ms observation. Synthetic slow frames switched Auto to Eco.
- **Audio.** No microphone request on startup. A test oscillator connected to a MediaStream destination, not speakers, produced a normalized level of about 0.31 through the lab analyser. A simulated hidden-document event stopped the track and reset the switch. Device permissions and physical capture remain unverified.
- **Packaging.** Build, local tarball, nine JavaScript entry points and strict TypeScript consumer checks. Separate packed-example smoke tests in Chromium at 390 × 760: Vanilla material and button interaction, React StrictMode mount, pulse, prop change and unmount with no canvas remaining. No npm publication.

**Не проверено / Not verified:** Safari, Firefox, real handheld GPUs, hardware power consumption, sustained thermals, long-session memory behavior or frame pacing on users' devices. The motion clip uses scripted interactions and fixed browser-clock increments; it is a visual demonstration, not an FPS trace.

## Повторить / Reproduce

From the repository root, not the packed library:

```sh
npm test
npm run build
npm pack
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:browser
```

The [browser harness](../tests/browser.mjs) intercepts a local test origin and serves checkout files without starting a public server. Choose a compatible Chromium with `CHROMIUM_PATH`; set `GF_SCREENSHOTS` to an output directory for PNGs. To repeat only the timing sample, set `GF_TEST=benchmark`. Packed consumer and React checks were separate from this harness.
