# Gravity Field 0.4 — Acceptance

Development branch based on the 0.3.0 tree merged to GitHub main as
`b7b8bbb40385a71f42f76eac643ce5094fbf35eb`. QuietMix is unchanged. No
GitHub release, package publication, or merge is part of this acceptance.

## Reproduce

```sh
npm test
npm run build
npm pack --dry-run
# Optional browser dependency and an available Chromium executable.
npm install --no-save playwright
npm run test:browser
npm run test:motion
npm run test:desktop
npm run test:idle
npm run test:fusion
npm run test:optics
npm run test:audio
npm run test:studio
npm run test:optics-perf
```

The browser tests load the real production HTML/ES modules from a fixture origin
without live network requests. Desktop and mobile dimensions are Chromium
viewports, not separate physical devices. Audio testing uses a generated
oscillator and Chromium's test microphone, never a user's device.

## Stage results

| Stage | Checks |
| --- | --- |
| Fusion | 8 unit tests; Chromium shader bridge, isolated controls and collision pulses. |
| Depth, Light, Ripple | Numerical profile tests plus actual WebGL2 pixel comparison, Canvas2D fallback and resource disposal. |
| Morph | 8 unit tests and the interactive shape demonstrations; tests across viewport sizes and reduced motion. |
| Audio | 5 unit tests, local oscillator and test microphone; Studio also analyzed a local WAV file. No real user devices. |
| Studio | Presets, import/export, undo/redo, effect toggles, animation timeline, two themes, reduced motion. |
| Desktop | Linux portable C++ policy and HLSL→SPIR-V checks; no complete native Windows build or runtime sign-off. |

The combined Node suite currently passes 87 tests. Legacy material/lab, 0.3 desktop
and Idle browser suites passed; two initially failing motion cases both passed
on targeted re-runs with the previous lab layout restored.

## Scope of verification

- The optics suite compiles and executes the real WebGL2 shaders. It checks
  pixel changes for layers, parallax, light and ripple (including material
  profiles and multiple wave intersections), legacy equivalence when effects
  are off, no-WebGL fallback, and release of GPU allocations.
- Fusion covers shape isolation, time-step behavior and optical contacts, plus
  real mouse and keyboard interaction in Chromium. A click within the
  decorative bridge does not dispatch an action to either connected control.
- Morph unit tests include arbitrary and concave contours, mid-flight
  reversal, and synthetic 60/90/120/144 Hz invariance. These are integrator
  checks, not hardware display measurements.
- The audio adapter checks local RMS, peaks, band response and track teardown.
  No real microphone, Windows loopback or protected desktop content was tested.

## Windows and hardware limits

The Gravity Desktop technical prototype is isolated from the web package and
QuietMix. Linux-side policy and shader checks are not a native Windows build or
runtime test. See [DESKTOP-OPTICAL.md](DESKTOP-OPTICAL.md) for reproduction,
privacy guarantees, exclusions and the native test checklist. Do not treat
cloud software GL as a hardware-GPU result or a 60 FPS guarantee.

## Software rendering benchmark

Chromium 158 with ANGLE SwiftShader; Balanced quality, 12 moving surfaces and
overlapping waves, two runs per viewport, at least 3.5 seconds per run. Counts
are optical render submissions per second in the isolated renderer, not system
display FPS. Time in milliseconds is the p95 interval between submissions.

| Viewport | Legacy submissions/s | New optics submissions/s | Legacy p95 ms | New optics p95 ms |
| --- | ---: | ---: | ---: | ---: |
| 1120×730, DPR 1 | 9.21–14.65 | 7.11–7.39 | 116.7–216.7 | 216.6–233.4 |
| 390×770, DPR 1.35 cap | 13.93–16.31 | 8.21–8.73 | 116.7 | 200–250 |

The 60 FPS target was not reached on this software path. In isolated testing,
a warmed renderer used one program, two textures and one backdrop upload; tracked
GPU allocations returned to zero after destruction. The software driver
reported a disjoint timer query, which is not physical GPU timing. A run
without software-forcing flags still selected SwiftShader and was rejected by
the hardware-only benchmark guard. **Hardware: no result.**
