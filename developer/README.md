# Gravity Inspector & Haptics

`/developer/` is a small working harness separate from Studio or QuietMix.
The mint outlines are actual registered optical geometry; the dashed cyan
outlines are DOM bounding rectangles from the current browser viewport.
They are an approximation of hit bounds: CSS clip paths, occluding elements,
and rounded corners are handled by the browser's real hit testing. The SVG
overlay never handles pointer events or keyboard input.

```js
import { mountGravityInspector, readGravityInspector } from 'gravity-field/gravity-inspector';
import { GravityHaptics, bindGravityHaptics } from 'gravity-field/gravity-haptics';

const inspector = mountGravityInspector(debugSidebar, {engine});
inspector.select('Glass panel');
const snapshot = readGravityInspector(engine); // JSON-compatible
const haptics = new GravityHaptics(); // off initially
const binding = bindGravityHaptics(controlRoot, {engine, haptics});
enableCheckbox.addEventListener('change', () => {
  haptics.configure({enabled:enableCheckbox.checked});
});
function unmount() {
  inspector.destroy(); binding.destroy(); haptics.destroy();
}
```

The inspector consumes existing rendering notifications. It does not start
its own animation loop, invoke the renderer or read GPU pixels. Overlay
coordinates update on rendered frames and viewport scroll/resize; metric
labels update at a lower rate. Active FPS is browser submission cadence;
CPU time includes command submission; GPU time stays unknown when a
non-disjoint timer sample has not been reported. JSON exports geometry,
surface identifiers, material/optical parameters and engine counters, not
labels, arbitrary DOM, audio, input values or application data. Bridge shapes
have no hit target. In idle, the UI says **Idle** instead of presenting zero as
a refresh-rate measurement.

Haptics uses Vibration API when the browser advertises it, after trusted host
activation, and respects reduced motion and visibility. Some browsers expose
the API but still suppress vibration; those controls continue to function.
Use a bounded explicit `feel(pattern, metadata)` callback to supply a native host
bridge; no host is assumed. The return value from `pulse` is acceptance, not
physical confirmation. `data-gravity-haptic="off"` disables a specific control.
No pointer capture, event cancellation, timers, background requests, or
permission prompts are installed by the binding. Collision pulses listen for the
engine’s `gravity-contact` on its own stage and may be disabled independently.
