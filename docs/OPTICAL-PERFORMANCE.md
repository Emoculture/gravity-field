# Gravity Field 0.4 · Optical renderer measurements

Measured in Chromium 158.0.8127.0 in the Linux cloud environment using ANGLE
Vulkan SwiftShader (software WebGL2). The mobile column describes a viewport
and DPR emulated in the same browser, **not a physical phone**. This compares
the 0.4 legacy shader against 0.4 with the extended optics, not full Studio
or the Windows experiment.

**Workload:** 12 rounded shapes including three window-size surfaces, a moving
surface, traveling pointer, and two continuously retriggered ripples. Both
variants run Balanced at identical render resolution. Extended optics use
two depth layers, three dynamic lights, and the Glass ripple profile. Each
condition is measured for two 3.5+ second runs with alternating order and a
warm-up. Timings use actual browser callbacks and our own draw submissions,
not an artificial clock. The browser does not report physical screen presents.

| Viewport / actual canvas | Optional effects | Submissions/s | RAF interval p95 | JS submission p95 | GL draws query p50 |
| --- | --- | ---: | ---: | ---: | ---: |
| 1120×730 / 1120×730 | Off, legacy shader | 9.21–14.65 | 116.7–216.7 ms | 0.6–0.7 ms | 62.27–66.98 ms |
| 1120×730 / 1120×730 | On | 7.11–7.39 | 216.6–233.4 ms | 2.2–6.4 ms | 193.58–230.29 ms |
| 390×770 / 527×1040 | Off, legacy shader | 13.93–16.31 | 116.7 ms | 0.4–0.5 ms | 53.97–62.31 ms |
| 390×770 / 527×1040 | On | 8.21–8.73 | 200–250 ms | 0.4 ms | 96.26–228.52 ms |

Software GL draw measurements are from the disjoint timer extension, with only
1–4 completed samples per trial; the timer describes the software pipeline,
not a physical GPU. JS submission excludes asynchronous raster work. The
raw outcomes, timing sample counts, actual render dimensions, and draw
region counts are in [optics-perf-software.json](optics-perf-software.json).

- Each prewarmed variant used one active program, one vertex buffer and two
  textures. One initial backdrop upload per variant; no re-upload on motion.
  Nominal source and path textures (including the estimated scene mip chain)
  occupy about 4.17 MiB desktop or 1.53 MiB mobile viewport. These figures
  are not measured VRAM and exclude drawing/compositor surfaces and driver
  allocations. Program, texture and vertex-buffer counters returned to zero
  after disposal in both scenes.
- **60 FPS not met under this software stress.** These results quantify
  the additional cost of optical texture sampling and lighting with fixed
  quality. Eco caps the advanced shader at one layer, one light and two
  ripples and disables secondary dispersion/reflectivity. Auto can select a
  lower quality; it cannot guarantee 60 FPS on arbitrary hardware.
- **Hardware results: unavailable.** A separate run without forced software
  still advertised SwiftShader. The hardware-mode test rejected that driver.
  No claims are made here for 60/90/120/144 Hz device performance.

Reproduce with Node/Playwright and Chromium (set CHROMIUM_PATH if using a
non-Playwright executable):

```sh
GF_TRIALS=2 GF_BENCH_OUTPUT=optics-perf.json npm run test:optics-perf
GF_HARDWARE=1 GF_TRIALS=2 GF_BENCH_OUTPUT=optics-perf-hardware.json npm run test:optics-perf
```

Hardware mode requires a confirmed non-software driver. Run independently
from other browser suites or video capture to limit contention.
