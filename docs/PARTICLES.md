# Gravity Particles · 0.5

Gravity Particles draws brief internal specks on explicit input, motion and
sound feature changes. The host owns the frame loop and all permission
decisions. Nothing acquires microphone or system input, writes recordings,
transmits telemetry, or reads DOM pixels.

```js
import { ParticleField } from 'gravity-field/gravity-particles';
import { MaterialRenderer } from 'gravity-field/renderer';

const field = new ParticleField({
  density: .55, size: 3, speed: 45, glow: .55, adaptive: true,
});
const renderer = new MaterialRenderer(canvas);
field.burst(120, 80, .8); // root-local CSS pixels (for example a collision)

function existingFrame(dtSeconds, frame, numericAudio) {
  const particles = field.step(dtSeconds, {
    shapes: frame.shapes,
    quality: frame.quality,
    audio: numericAudio, // optional amplitude, peak, bass, each in [0,1]
  });
  renderer.render({...frame, particles});
  return field.awake; // queue more frames only if something needs animation
}
```

- Default is off. Construct with options or call configure to opt in;
  configure(false) clears pending and visible particles.
- Supply stable shape ids in both the physics and render lists. Particle
  association is through the id, not DOM stacking order or array position.
  Presses and collisions call burst; displacement and moderate rising
  sound edges are detected without a separate timer. A sustained unchanged
  sound level is not a continuous emitter.
- Density and glow are 0–1, size is 0.8–11 CSS pixels, and base speed is
  0–160 CSS pixels per second. Adaptive mode caps the simulation at
  48 Ultra, 32 Balanced, 12 Eco, 0 Static. Density scales the caps.
  A nonadaptive host still cannot exceed 48, and Static remains disabled.
- A single instanced GL draw clips against the owner's rounded or convex
  polygon silhouette, including rotated shapes. It reuses the material
  polygon texture and allocates its own small vertex buffer and program
  lazily. It doesn't create an atlas, read pixels, or repaint the backdrop.
- Canvas2D fallback continues rendering ordinary glass without particles
  (diagnostic status unavailable). For reduced motion the host chooses
  Static. Static clears the springs and GL resources. An idle WebGL
  renderer keeps its cached resources until destroy; no frame is scheduled
  by this module.
- ParticleField returns a reusable list, usable until the next step. Call
  clear and renderer.destroy during teardown.

## Verification

- Node: `node --test lib/gravity-particles.test.js`.
- WebGL2 and fallback: `node tests/particles-browser.mjs`, with Playwright and
  Chromium available. Set CHROMIUM_PATH for a non-Playwright executable.
- Optional browser benchmark: `GF_PARTICLE_BENCH=1 node tests/particles-browser.mjs`.
  Use `GF_HARDWARE=1` to try hardware mode; that run rejects software drivers.

### Isolated software run

Chromium with ANGLE SwiftShader submitted two Balanced 3-second trials per
condition at 720×460, on a two-surface scene and a peak of 32 particles.
Off: 59.01–60.00 submissions/s, frame interval p95 16.8 ms. On:
60.00 submissions/s, p95 16.7 ms. This low-load measurement is not a
full-Studio stress test, a hardware measurement, or an estimate of physical
screen presents. The sampling resolution does not establish a performance
improvement from enabling particles.

The same run confirmed different pixel values inside the rounded and rotated
polygonal surfaces, identical pixels at sample points outside each owner
mask, one extra instanced draw, no extra backdrop upload, and disposal of
the extra particle program in Static mode. The Canvas2D fallback was
verified by withholding WebGL2; no particles were reported.
