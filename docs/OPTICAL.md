# Gravity Field 0.4 · Optical Physics

The secondary optical passes reuse one WebGL2 material program and the host's
existing backdrop texture. They are opt-in. Components keep their ordinary DOM
geometry, interaction, and labels. The shader never reads text, icons, foreground
controls, the DOM, the microphone or the screen. The owner supplies one
origin-clean backdrop.

```js
import { MaterialRenderer } from 'gravity-field/renderer';
import { materialAt } from 'gravity-field/materials';

const renderer = new MaterialRenderer(canvas);
renderer.render({
  width: 720, height: 480, dpr: devicePixelRatio,
  quality: 'balanced', theme: 'dark', material: materialAt('glass'),
  materialId: 'glass',
  backdrop, backdropRevision: 1, time: performance.now() / 1000,
  pointer: {x: 340, y: 145},
  shapes: [{x: 360, y: 240, width: 280, height: 155, radius: 32, group: -1}],
  waves: [{x: 335, y: 160, age: .22, strength: .8}],
  opticalPhysics: {
    depth: {
      thickness: 18, parallax: .7, layers: [
        {depth: .26, refraction: .64, dispersion: .2, reflectivity: .08, opacity: .7},
        {depth: .7, refraction: .42, dispersion: .28, reflectivity: .16, opacity: .6},
      ]
    },
    light: {sources: [
      {direction: [-.64, -.77], intensity: .9, temperature: 4800},
      {followPointer: true, x: 360, y: 118, radius: 270, intensity: 1.15, temperature: 9000},
    ]},
    ripple: {amplitude: 1.2, speed: 265, damping: 2},
  }
});
// When removing the stage:
renderer.destroy();
```

All positions, radii, thicknesses, and distances are CSS pixels. Wave ages are
seconds. Light temperature is an approximate blackbody RGB, not calibrated
spectral output. Change the backdrop revision only when the contents change.

- **Depth** sorts the supplied layers from front to back. Each interface
  contributes a cumulative deflection plus wavelength separation; a secondary
  re-sample simulates an internal reflection. Pointer position changes the
  view offset with layer depth. This uses one scene texture, not an actual
  3D ray tracer. Set depth to false, thickness to zero or layers to an empty
  array to leave the underlying surface unchanged.
- **Light** combines local point lights, directional lights, and sources
  that follow the pointer. Point sources use geometric falloff. Surface
  movement changes each local incidence angle. A directional source uses
  the direction tuple; provide both x and y for a point position. Dynamic
  lights add to ordinary studio lighting; setting light to false disables
  the new sources, not the underlying material's neutral highlights.
- **Ripple** combines waves as a bounded superposition. Each wave moves
  radially, oscillates and loses energy. Overlap changes the refraction and
  normal, but does not model fluid turbulence. Set ripple to an empty object
  to apply a distinct Glass, Ferrofluid or Elastic Gel profile via
  materialId. Omit ripple for the previous profile, or set it to false to
  disable all waves. The renderer consumes waves; use the engine pulse API
  or age wave impulses in your own existing scheduler. The renderer never
  creates a timer.

| Quality | Max layers | Max dynamic lights | Max waves | Depth dispersion / internal reflection |
| --- | ---: | ---: | ---: | --- |
| Ultra | 3 | 4 | 6 | Yes |
| Balanced | 2 | 3 | 6 | Yes |
| Eco | 1 | 1 | 2 | Off |
| Static | 0 | 0 | 0 | Off |

Canvas2D fallback draws ordinary bounded lenses and simpler waves. It does
not emulate chromatic depth or multiple dynamic lights. Hit areas and labels
remain ordinary independently layered DOM; negative shape groups keep
controls optically separate too.

WebGL2 acceptance: `npm run test:optics`, with Playwright and local Chromium.
By default the test forces SwiftShader; set `GF_HARDWARE=1` to make the same
pixel checks without forcing software. Hardware mode rejects an unconfirmed
driver rather than reporting it as a hardware result.

## Through MaterialEngine

Pass the same options on construction or change the current settings
independently. Options are shallow patches at the effect key; include all
attributes of an effect you are replacing.

```js
import { MaterialEngine } from 'gravity-field/engine';

const engine = new MaterialEngine({
  root, backdrop, material: 'glass',
  opticalPhysics: {
    depth: {thickness: 23, parallax: .8},
    light: {sources: [{followPointer: true, radius: 300, temperature: 6900}]},
    ripple: {},
  }
});

const detach = engine.attach(panel, {group: -1});
engine.setOpticalPhysics({light: false});       // depth and ripples are unchanged
engine.pulse(120, 80, .8);                      // Root-local CSS px, relative strength
// On teardown:
detach();
engine.destroy();
```

## Rendering budget

A renderer for a legacy host or inner control atlas first compiles the 0.3
variant. The advanced shader is compiled only when an enabled optical
extension first needs it. Enabling the first extension may cause one
additional texture upload; adjusting live settings or disabling individual
extensions does not recompile the shader. Both paths use one active shader
program and two texture allocations. Static mode releases these resources.

For engine wiring, independent effect switches, privacy notes, and
Studio/Windows scopes, see [0.4 integration](OPTICAL-USE.md).
