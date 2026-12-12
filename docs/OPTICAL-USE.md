# Gravity Field 0.4: integration

All settings below are opt-in. The 0.3 engine and original component imports still work without changes; the native sample is not a dependency. The renderer samples a supplied backdrop (or its internal artwork). Labels, icons, focus, hit regions and normal accessibility stay in the DOM.

## Web and WebView2

```js
import { MaterialEngine } from 'gravity-field/engine';

const engine = new MaterialEngine({
  root: document.querySelector('#stage'),
  quality: 'auto',
  material: 'glass',
  opticalPhysics: {
    depth: { thickness: 18, parallax: 0.8, layers: [
      { depth: 0.3, refraction: 0.55, dispersion: 0.12 },
      { depth: 0.8, refraction: 1.15, reflectivity: 0.35 }
    ] },
    light: { sources: [
      { direction: [0.2, -1], temperature: 4100, intensity: 1.2 },
      { x: 220, y: 80, radius: 210, followPointer: true, intensity: 0.75 }
    ] },
    ripple: { amplitude: 0.9 }
  }
});

// Group only opt-in visual surfaces. Keep navigation/action buttons in -1.
engine.setFusion({ tension: 0.6, reach: 58 });
for (const el of document.querySelectorAll('.specimen')) {
  engine.attach(el, { group: 3, draggable: true });
}
engine.setPhysics({ mass: 1.3, viscosity: 0.55 });
engine.pulse(150, 100, 0.8);
```

With Fusion enabled, attachment options without a group default to `-1`.
On engines using the 0.4 Fusion API, disabling it also isolates all optical groups; engines that never opt in retain the 0.3 grouping and merge behavior. Explicit same-group surfaces can attract and add a render-only liquid neck; it is not a DOM child, never handles input and is excluded from layout/focus. Keep toolbar and action buttons in negative groups. In a draggable design that must never move hit regions over one another, attach decorative siblings to the group and keep the interactive handles in their own layout. Fusion does not merge HTML elements, change their hit-test tree, or undo overlap explicitly created by application layout. For render-only integration, import `GravityFusion` from `gravity-field/gravity-fusion`; budget its output after the real shapes and forward the optional collision pulses separately.

Pass a fresh configuration to `setOpticalPhysics({ depth:false, light:false, ripple:false })` to disable these optical passes independently. Omit a setting when patching to leave it untouched; set `ripple:undefined` to restore the 0.3 ripple profile. The profile for a configured ripple is material-specific, and cross-wave interference happens in the fragment shader. The stage-local lights take CSS pixels; directional lights take an X/Y vector. Source artwork is not captured from the page. Extra layers and light counts are bounded by quality; Canvas2D fallback draws simplified materials, not the shader. Reduced motion selects Static.

## Morph

Use `createMorph` from `gravity-field/gravity-morph` with an SVG path or a renderer callback. Points are stage-local, the contour is closed, and SVG is layered separately from labels and controls. Choose any two compatible simple outlines, including different vertex counts. Retargeting keeps velocity rather than restarting the motion. If the host already has its own scheduler, use manual stepping with seconds.

```js
import { createMorph, MORPH_PAIRS } from 'gravity-field/gravity-morph';
const [small, large] = MORPH_PAIRS.buttonMenu;
const shape = createMorph(document.querySelector('#optical-outline'), small);
document.querySelector('#menu-toggle').onclick = () => shape.to(large);
// Dispose with shape.destroy().
```

Keep a real button/menu/dialog separate from the outline. The SVG should have `pointer-events:none`; toggle the normal HTML component's expanded and focus state as usual.

## Audio and privacy

```js
import { createGravityAudio } from 'gravity-field/gravity-audio';
const meter = createGravityAudio({
  smoothing: 0.66,
  onFrame: metrics => engine.setAudioFeatures(metrics, { sensitivity: 1.3 })
});
micButton.addEventListener('click', () => meter.startMicrophone().catch(showDenied));
stopButton.addEventListener('click', () => {
  meter.stop();
  engine.setAudioFeatures(null);
});
```

No recording, networking, upload or persistent PCM/FFT samples. The context computes local RMS, peaks and frequency bands. The library never requests a microphone on import or mount. Connect an existing `AudioNode` or a user-authorized `MediaStream` with `connect()`. For a live system/tab mix, share audio only through the browser or host's own consent flow; browser and OS support vary. No silent system loopback. A host such as QuietMix can use `push({amplitude,peak,bass,mid,treble})` with metrics it already owns; no need to change its audio engine. Borrowed nodes and streams stay caller-owned. Destroy bindings and engine when the application unmounts.

## Gravity Studio

Start the local server with `npm start` and open `/studio/`. The preset schema
and exports belong to the editor; keep physical and optical settings separate
from the controls that use them. The 0.2 lab (`/`) and 0.3 desktop (`/desktop/`)
remain available. Native Gravity Desktop is experimental; see the independent
[Windows notes](DESKTOP-OPTICAL.md).
