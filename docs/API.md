# Gravity Field 0.2 · API

**ES modules · DOM · CSS pixels · seconds · radians**  
[Vanilla JS](../examples/vanilla/index.html) · [React](../examples/react/MaterialPanel.tsx) · [Types](../lib/index.d.ts)

## Choose an entry point / Выберите точку входа

| Import | Use |
| --- | --- |
| `gravity-field` | Public exports for the current engine, presets, solver, renderer and component bindings. |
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
| `ultra` | 2 | 60 | 32 |
| `balanced` | 1.35 | 60 | 28 |
| `eco` | 0.8 | 30 | 16 |
| `static` | 0.65 | on change | 16 |

These are budgets, not measured FPS or minimum quality guarantees. Pixel caps can reduce the effective resolution. Auto starts at Balanced, drops to Eco under sustained slow frames and retries Balanced after recovery. Reduced motion forces Static, disabling drag physics and waves; provide keyboard controls or direct position setters where placement is essential. The Canvas 2D fallback draws simplified highlights, not the full GLSL fusion and dispersion.

`field.stats` exposes `fps` (active samples, 0 at rest), `mode` / `renderer`, `quality`, `requestedQuality`, `visible`, `frames`, `active`, `omitted` and `rendererStats`. Renderer mode is `webgl2`, `canvas2d` or `static`. The root mirrors the mode and effective budget in `data-gf-renderer` and `data-gf-quality`. Over-budget controls retain their native DOM; use the `data-gf-drawn` attribute to apply transparent styles selectively. Inactive, hidden and offscreen stages do not need a continuous requestAnimationFrame loop. A shared active canvas still composites stationary neighbors.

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
