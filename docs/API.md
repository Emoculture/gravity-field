# Gravity Field 0.2 · API

**ES modules · DOM · CSS pixels · seconds · radians**  
[Vanilla JS](../examples/vanilla/index.html) · [React](../examples/react/MaterialPanel.tsx) · [Types](../lib/index.d.ts)

## Choose an entry point / Выберите точку входа

| Import | Use |
| --- | --- |
| `gravity-field` | Public exports for the current engine, presets, solver, renderer and component bindings. |
| `gravity-field/motion` | Independent waveform driver, spring and controller. No GLSL imports. |
| `gravity-field/motion-controls` + `gravity-field/motion-controls.css` | Spring bindings for tabs, sliders, toggles, layout, menus and dialogs. |
| `gravity-field/motion-optics` | Optional optical overlay for motion controls; imports the renderer. |
| `gravity-field/engine` | One `MaterialEngine` per shared surface. Creates its layers and schedules frames. |
| `gravity-field/components` | Import just the binding functions you need. No renderer or CSS is imported by this module. |
| `gravity-field/materials` | Preset data and pure interpolation helpers. |
| `gravity-field/physics` | `MaterialPhysics` with no DOM, microphone or GL dependency. |
| `gravity-field/renderer` | `MaterialRenderer` for applications with their own animation loop. |
| `gravity-field/legacy/physics`, `gravity-field/legacy/renderer` | Original `Spring`, `FieldPair`, `WaveField` and `GravityRenderer`. |
| `gravity-field/shaders` | Unchanged upstream `VERTEX` and `FRAGMENT` strings, not the specialized material shader. |
| `gravity-field/components.css` | Optional 0.1 base styles. Override opaque backgrounds when using a surface. No lab styles required. |

The examples assume the local tarball has been installed. For a directly served ES module use `../lib/engine.js` etc. relative to your page. TypeScript users should use a modern ESM resolver (Bundler or NodeNext) with DOM types. In React, initialize in an effect, not during server rendering. React is not a dependency of the library.

## Stage / Сцена

```html
<div id="field">
  <button id="a" type="button">A</button>
  <button id="b" type="button">B</button>
</div>
<style>
  #field { height: 240px; display: flex; align-items: center;
           justify-content: center; gap: 30px; overflow: hidden }
  #field button { width: 84px; height: 84px; border-radius: 50%;
                  background: #394035; color: white; border: 0 }
  #field button[data-gf-drawn] { background: transparent }
  #field button:focus-visible { outline: 2px solid currentColor; outline-offset: 3px }
</style>
```

```js
import { MaterialEngine } from 'gravity-field/engine';
import { button } from 'gravity-field/components';

const root = document.querySelector('#field');
const field = new MaterialEngine({
  root,
  material: 'ferrofluid',
  quality: 'auto',
  theme: 'dark',
  physics: { viscosity: 0.52 },
  onStats: ({ mode, quality, active, fps }) => {
    root.title = [mode, quality, active ? fps + ' fps' : 'idle'].join(' / ');
  }
});

const options = { group: 1, shape: 'circle', draggable: true };
const detachA = button(field, root.querySelector('#a'), { ...options, id: 'a' });
const detachB = button(field, root.querySelector('#b'), { ...options, id: 'b' });

function join() {
  field.move('a', [14, 0]);
  field.move('b', [-14, 0]);
}
function turnIntoDiamond() {
  field.update('a', {
    shape: 'polygon', vertices: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]
  });
}
function unmount() {
  detachA();
  detachB();
  field.destroy();
}
```

**RU.** Сцена должна иметь ненулевые размеры. Используйте один экземпляр на группу, а не по экземпляру на кнопку. Встроенный фон и слой с материалом находятся под обычными элементами. Оставляйте фон прикреплённой кнопки прозрачным, иначе он перекроет эффект. Если нужен собственный CSS transform, примените его на внутреннем элементе. Для изменения размера меняйте размеры в макете, а не масштаб уже отрисованной поверхности.

**EN.** Give the root a real layout size. The engine creates a backdrop canvas at z-index 0 and a material layer at 1; attach controls above them. It manages position, individual CSS translate/rotate/scale, transform origin and drag touch action on attached elements. Keep their visible backgrounds transparent only when drawn. Use an inner child for additional transforms. Avoid transformed ancestors, nested attached elements and independent stacking contexts that obscure the renderer. The native DOM hit area remains rectangular even with a polygon shader mask.

### Constructor

`new MaterialEngine({ root, canvas?, backdrop?, material?, quality?, theme?, physics?, onStats? })`

- `root`: a mounted HTMLElement. Keep the size stable during each measurement. The engine makes a static-positioned root relative and sets isolation.
- `canvas`: optional dedicated HTML canvas **inside the root**. Do not initialize a WebGL context on it. The renderer composites through 2D and uses a separate internal WebGL2 buffer. If omitted, the engine creates and removes its own canvas.
- `backdrop`: optional origin-clean `CanvasImageSource`; omitted or null selects a procedural background. See the texture contract below.
- Defaults: `glass`, `auto`, `dark`. `physics` overrides preset physics. `onStats(snapshot)` is sampled, not a per-frame animation hook.

### Surfaces and components

`field.attach(element, options?) → dispose()`. Attach a descendant, not the root, injected layers or a duplicated element. The id defaults to the element id or a generated one. Give movable components a stable unique string id.

| Option | Meaning |
| --- | --- |
| `group` | Equal nonnegative integer ids allow attraction, impulse sharing and optical fusion. Default 0. Use -1 to isolate. |
| `shape`, `radius` | Default rounded box, radius in CSS pixels. A circle needs a square layout box. A capsule uses half the shorter dimension. |
| `vertices` | Ordered convex polygon, 3–12 pairs normalized to the element box, from [0,0] to [1,1]. Takes priority over the rounded rectangle. Use consistently ordered vertices for smooth morphs. No holes, self-intersections or arbitrary SVG paths. |
| `rotation` | Radians about the center. |
| `draggable` | Opt-in pointer capture and placement. Do not enable on native range controls or where it would block scrolling. |
| `direct` | Opt in to exact `move()` positions when an external oscillator already owns position. Size and other body properties still use the material engine. |
| `onDetach` | Optional cleanup when the surface is removed or the engine is destroyed. |

All helpers in `gravity-field/components` take `(field, element, options?)` and return a disposer. They are bindings, **not replacements for HTML semantics**. The host owns focus, dialog state, values and ARIA. `button`, `card`, `switchControl`, `slider`, `menu`, `navigation`, `modal` and `container` set default radii of 24, 22, 22, 16, 18, 24, 26 and 16 px respectively. Switch, range, menu and modal bindings invalidate layout on change, input, toggle and close respectively when those events reach the bound element. For a native modal in the browser top layer, create a separate stage **inside** the dialog. For an open dropdown, attach its expanded panel as a separate surface; invalidate after changing visibility.

### Changes during interaction

| Method | Contract |
| --- | --- |
| `setMaterial(id)` | Select `glass`, `ferrofluid` or `elastic-gel`. Resets overrides; apply custom physics and optics **after** this call. |
| `setPhysics(partial)` | Attraction, viscosity and elasticity, each 0–1. Higher viscosity damps motion. |
| `setOptics(partial)` | `refraction`, `dispersion`, `roughness`, `metallic`, `merge`, `opacity` and `tint` (RGB tuple); channels and scalars are 0–1. |
| `setQuality(id)` / `setTheme(id)` | Choose a budget or `auto`; theme is `dark` or `light`. Theme affects the procedural substrate and lighting, not the host page's text styles. |
| `move(id, [dx,dy])` | Set the offset relative to the original layout anchor, not relative to the previous frame. |
| `update(id, partial)` | Change geometry/group/drag options without replacing the element. Returns false for an unknown id. Use `vertices: undefined` to remove the polygon. |
| `reset()` | Clear user placement, not physics settings or chosen material. |
| `pulse(x,y,strength=1)` | Emit a short wave at stage-local CSS coordinates, measured from the inner top-left. Strength is normalized. |
| `setAudioLevel(level)` | Pass a normalized amplitude, not raw samples. Use 0 when disconnected. No microphone permission is requested by the library. |
| `setBackdrop(source, revision?)` | Set an explicit texture or null. Omit revision to bump the current one. |
| `invalidate()` | Re-measure layout and schedule a draw. Use after reordering, showing a panel, or changing position without a size change. |
| `destroy()` | Stop scheduling, detach all surfaces, release renderer resources and remove generated layers. Stop host-owned audio/video sources separately. |

### Texture contract / Откуда берётся фон

DOM elements are not generally valid WebGL textures. Gravity Field does not read other windows, screenshot your desktop, serialize the DOM or sample page pixels through CSS blur. The safe path is to own the background: pass an image after decoding, a canvas, a video frame or another origin-clean drawImage source. The engine scales it to the full root box. Pre-crop on a canvas if your design uses cover positioning. Text is layered above, so it remains readable rather than being refracted along with the background.

```js
const image = new Image();
image.crossOrigin = 'anonymous'; // set before src; the server must allow it
image.src = '/artwork.webp';
await image.decode();
field.setBackdrop(image);

// When a canvas is repainted:
// field.setBackdrop(sourceCanvas, ++revision);
// To return to the procedural field:
field.setBackdrop(null);
```

A changed image, video frame or canvas content requires a fresh revision. `invalidate()` alone only re-measures. Do not re-upload a static texture in every animation frame. A tainted canvas can prevent texture upload; avoid untrusted sources rather than depending on fallback behavior.

**RU.** Для точного совпадения фона нарисуйте его один раз в отдельном canvas и передайте его движку. Обновляйте ревизию только при фактической смене кадра. Чужой iframe, произвольная разметка и системные окна источниками не являются. Для удалённого изображения нужны CORS-заголовки сервера.

### Quality budgets and telemetry

| Requested | Max DPR | Target cadence | Visible surfaces |
| --- | ---: | ---: | ---: |
| `ultra` | 2 | display cadence | 32 |
| `balanced` | 1.35 | display cadence | 28 |
| `eco` | 0.8 | 30 | 16 |
| `static` | 0.65 | on change | 16 |

These are budgets, not measured FPS or minimum quality guarantees. Pixel caps can reduce the effective resolution. Auto starts at Balanced, drops to Eco under sustained slow frames and retries Balanced after recovery. Reduced motion forces Static, disabling drag physics and waves; provide keyboard controls or direct position setters where placement is essential. The Canvas 2D fallback draws simplified highlights, not the full GLSL fusion and dispersion.

`field.stats` exposes `fps` (active samples, 0 at rest), `mode` / `renderer`, `quality`, `requestedQuality`, `visible`, `frames`, `active`, `omitted` and `rendererStats`. Renderer mode is `webgl2`, `canvas2d` or `static`. The root mirrors the mode and effective budget in `data-gf-renderer` and `data-gf-quality`. Over-budget controls retain their native DOM; use the `data-gf-drawn` attribute to apply transparent styles selectively. Inactive, hidden and offscreen stages do not need a continuous requestAnimationFrame loop. A shared active canvas still composites stationary neighbors.

The library's JavaScript animation bindings share a demand-driven frame clock per Window (geometry before the stage renderer, optical overlays after it). Web Animations remain browser-managed. `field.invalidate(subtree)` can remeasure only an affected subtree; an argument-free call invalidates the whole stage. `frameMs` and `p95Ms` are submission intervals, `cpuMs` is measured engine-side work including calls into the graphics API, and `resolutionScale` is relative to that mode's resolution budget. The browser does not expose total system CPU load, dedicated GPU load or exact VRAM use through this API. When available `rendererStats.gpuMs` is the latest valid, asynchronous WebGL draw sample, not the end-to-end frame time.

## Use the solver or renderer alone

```js
import { MaterialPhysics } from 'gravity-field/physics';
import { materialAt, blendMaterial } from 'gravity-field/materials';
import { MaterialRenderer } from 'gravity-field/renderer';

const world = new MaterialPhysics();
const renderer = new MaterialRenderer(document.querySelector('canvas'));
const m = blendMaterial(materialAt('glass'), materialAt('ferrofluid'), 0.6);
world.sync([
  { id: 'a', x: 65, y: 80, width: 90, height: 60, radius: 25, group: 1 },
  { id: 'b', x: 160, y: 80, width: 90, height: 60, radius: 25, group: 1 }
]);
world.kick('a', 280, 0);

function draw(dt, time, backdrop) {
  const shapes = world.step(dt, m);
  return renderer.render({
    width: 240, height: 160, dpr: 1, theme: 'dark', quality: 'balanced',
    shapes, material: m, time, backdrop, backdropRevision: 1, waves: []
  });
}
// Host owns the frame loop, backdrop, scheduling and teardown:
// renderer.destroy(); world.clear();
```

`sync` receives the complete set of **target centers** on each layout change. Keep ids stable. Never feed an animated sample back as a new layout anchor. `step(dtSeconds, options)` accepts physics overrides plus `pointer` (hover point or null), `pressed` and `dragging` (id or null) and a bounding rectangle with top-left x/y. During drag, update the current target in `sync`. `kick(id,vx,vy)` uses CSS pixels per second. `world.active` indicates unsettled motion. Polygon coupling uses envelope approximations, not exact polygon collision tests.

The low-level renderer draws a transparent overlay. The host must also paint the matching background behind the canvas. `render(frame)` returns false if no suitable context or dimensions are available. Wave items use `{ x, y, age, strength }` with age in seconds; pointer is `{x,y}` or null. Supply `onInvalidate` in the optional second constructor argument to schedule a repaint after context restoration. Resource counters in `renderer.stats` track this instance's allocations, not total browser GPU memory.

## Gravity Motion / Движение отдельно от стекла

[Standalone example](../examples/motion/index.html) · [Types](../lib/motion.d.ts)

**RU.** Для движения без стекла импортируйте именно `gravity-field/motion`. Модуль зависит только от пружины из `physics.js`: не загружает шейдер, не создаёт canvas и не запрашивает микрофон. Оранжевая точка в примере показывает цель, зелёная — отстающую от неё пружину. Сравните синус и прямоугольный импульс при одинаковой вязкости.

**EN.** The Motion subpath depends only on the scalar physics module. Use the specific subpath instead of the aggregate package entry if you want no renderer in the module graph.

```js
import { createMotion, sampleWave } from 'gravity-field/motion';

const bob = createMotion(document.querySelector('#indicator'), {
  waveform: 'sine', frequency: 0.6, amplitude: 18, axis: 'y',
  viscosity: 0.55, elasticity: 0.65, quality: 'auto'
});
bob.set({ waveform: 'triangle' }); // Retains phase, position and velocity.
bob.pause();
bob.start();
const peak = sampleWave('sine', 0.25); // 1
// bob.destroy(); // On unmount
```

`createMotion(elementOrCallback, options?)` starts immediately unless `autoplay: false`. It returns a controller with a `settings` snapshot, `set(partial)`, `start()`, `pause()` and `destroy()`. A paused controller holds its last frame. An element target uses the individual CSS `translate` property, not the whole `transform`. Use an inner child if `MaterialEngine` already owns the same element's translation. Destroy releases the observers and restores the previous translation if still owned by Motion.

| Setting | Range | Default |
| --- | --- | --- |
| `waveform` | `sine`, `saw`, `triangle`, `pulse` (50% duty) | `sine` |
| `frequency` | 0.1–8 cycles per second | 1 |
| `amplitude` | 0–100 CSS px of target excursion; the spring can overshoot | 24 |
| `viscosity` / `elasticity` | 0–1 | 0.55 / 0.65 |
| `axis` | `x` or `y` for an element | `y` |
| `quality` | `auto`, `full`, `eco`, `static` | `auto` |

`normalizeMotion(options)` returns bounded settings. `WAVES` and `sampleWave(name, cycle)` take cycles, not radians or elapsed time. The frame callback receives `{value, velocity, target, phase, time, dt, quality}`: position and target in CSS px, velocity in px/s, phase in [0,1), elapsed active time and step in seconds, and effective quality. Browser reduced motion forces a neutral static frame. Eco limits frame cadence; Auto can fall back to Eco. Element targets observe intersection. For a callback, call `pause()` if your own drawing area is hidden inside a still-visible document.

### Control bindings / Интерактивные элементы

For a bundler, import `gravity-field/motion-controls.css` once. For a static page, link `motion-controls.css` and import from `./lib/motion-controls.js`. No WebGL is required for these bindings.

```html
<div id="controls">
  <nav aria-label="Wave">
    <button type="button" data-motion-tab="sine" aria-pressed="true">Sine</button>
    <button type="button" data-motion-tab="pulse" aria-pressed="false">Pulse</button>
  </nav>
  <label>Amplitude
    <span class="motion-slider"><input type="range" min="0" max="100" value="18"></span>
  </label>
  <button type="button" role="switch" aria-label="Run" aria-checked="true"
          style="width:48px;height:26px;border-radius:20px"></button>
</div>
```

```js
import 'gravity-field/motion-controls.css';
import {
  magneticTabs, elasticSlider, fluidToggle, setMotionQuality
} from 'gravity-field/motion-controls';

// Reuse the controller from the previous snippet.
const controls = document.querySelector('#controls');
const input = controls.querySelector('input');
const toggle = controls.querySelector('[role=switch]');
setMotionQuality(controls, 'auto');
const tabs = magneticTabs(controls.querySelector('nav'), {
  onChange: waveform => bob.set({ waveform })
});
const slider = elasticSlider(input);
const enabled = fluidToggle(toggle);
input.oninput = () => bob.set({ amplitude: input.valueAsNumber });
toggle.onclick = () => {
  const running = toggle.getAttribute('aria-checked') !== 'true';
  toggle.setAttribute('aria-checked', String(running));
  if (running) bob.start(); else bob.pause();
};
function disposeControls() {
  input.oninput = toggle.onclick = null;
  enabled.destroy();
  slider.destroy();
  tabs.destroy();
  bob.destroy();
}
```

- `magneticTabs(root, {onChange, quality}?)` expects unique `data-motion-tab` buttons. Click, arrow keys, Home and End select enabled buttons. `select(value, {notify: false})` changes state silently and returns false for a missing/disabled value. Use `aria-pressed` for a segmented control, or supply a complete `role="tablist"` with tabs, labels and associated panels. The host displays the selected content.
- `elasticSlider(range, {onFrame}?)` preserves a native range and wraps it if no `.motion-slider` is present. Use `refresh()` after assigning `input.value` from code. `fluidToggle(button)` follows `aria-checked`; it does not install a second click handler. Both expose `thumb`, `refresh()` and `destroy()`.
- `growingMenu(trigger, panel)` exposes `open()` and `close({ hide: true })`. Without `hide` the host is responsible for hiding the panel after exit. The host also owns `aria-expanded`, keyboard behavior and focus management.
- `bloomDialog(dialog, trigger?)` uses native `showModal()` via `open(source?)`. `close(returnValue?)` returns focus to the source if possible. Escape follows the close path. Destroy the binding on teardown.
- `animateLayout(root, selector)` measures descendants and animates the change between layouts. Call `refresh()` after reordering. `setMotionQuality(root, quality)` controls descendant bindings; `balanced` and `ultra` map to `full`. This does not change independent `createMotion` controllers.
- Call `destroy()` on each binding before removing the associated DOM.

### Optional control optics / Оптика компонентов

```js
import { bindMotionOptics } from 'gravity-field/motion-optics';

// Call after magneticTabs, elasticSlider and fluidToggle.
const optics = bindMotionOptics({ root: controls });
optics.refresh();
// On teardown, call optics.destroy() before disposeControls().
```

This adapter **does** load the renderer. It discovers generated tab capsules and thumbs on mount, or accepts `controls: [{ control, thumb }]` explicitly. Pass `engine` for controls within an existing material stage. It samples the stage layers and reconstructs the rails into a small texture atlas rather than capturing the DOM. One shared renderer processes the group; each optical surface has a small presentation canvas. Rebind if the set of controls changes. Without this optional adapter the bindings keep their native interaction and spring motion.

## 0.4: Optical Physics / новые эффекты

See [optical API and examples](OPTICAL.md) for Depth, Light, Ripple, Fusion,
Morph and Audio. These are independently opt-in additions; the pre-0.4 paths
remain available. Native Gravity Desktop is a separate
[Windows 11 experiment](DESKTOP-OPTICAL.md), not a WebGL or QuietMix dependency.

## 0.5 Developer Experience

- [SDK and host integrations](SDK.md): minimal import, TypeScript, React,
  Electron, Tauri and WebView2, ownership and teardown.
- [Themes](THEMES.md), [Free & Pro contracts](TIERS.md), [Particles](PARTICLES.md)
  and [Inspector & Haptics](../developer/README.md).
- [Windows test build and boundaries](DESKTOP-05.md).
- `MaterialEngine.subscribe(fn,{everyFrame:true})` attaches a passive listener;
  it does not keep the engine awake. Without this option it reports with the
  standard diagnostic cadence. Dispose with the returned closure.
- `engine.setSurfaceTheme(idOrElement,{tint,opacity,refraction})` sends bounded
  overrides to the renderer. Pass `null` to restore global values.
- `engine.setParticles({enabled:true,density:.6})` activates a bounded,
  optional WebGL2 instance pass. `engine.setParticles(false)` disables it.
- `gravity-contact`: non-bubbling DOM event on the engine root for accepted
  Fusion contacts. Detail contains stage-local CSS pixel x/y and strength.
- `measureDisplayCadence()` is a short, cancellable measure of the foreground
  browser's requestAnimationFrame cadence **not** physical scan-out. Engine
  cycles, successful renderer submissions and WebGL draw calls are counted
  separately in diagnostic samples.
