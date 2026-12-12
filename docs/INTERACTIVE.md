# Gravity Field 0.3 · Interactive Physics

[Русский: быстрый старт](#demo) · [English: integration](#integrate) · [Nine bindings](#bindings) · [MotionWorld](#world) · [Texture contract](#texture) · [WebView2](#webview2)

<a id="demo"></a>
## Рабочий стол за минуту

Из корня репозитория запустите `npm start` (нужен Python 3) и откройте [рабочий стол на localhost](http://127.0.0.1:4173/desktop/). Вместо запуска через npm можно выполнить `python3 -m http.server 4173 --bind 127.0.0.1`. Это страница с HTML-окнами, она не управляет системой.

1. Перетащите **Генератор** за заголовок и отпустите у границы сцены. Потяните угол, чтобы изменить размер. Двойной щелчок по заголовку разворачивает окно и возвращает его обратно.
2. Выберите карточку **Ferrofluid**. В генераторе смените форму сигнала, задайте амплитуду и нажмите **Импульс**. Включите **Повтор** для серии импульсов. В статическом режиме оценивайте состояние элементов, а не анимацию.
3. Откройте **Настройки** в нижней панели. Для сравнения меняйте по одному параметру. Высокая вязкость гасит раскачивание, большая масса замедляет отклик на тот же импульс. Преломление меняет рисунок под стеклом, а не движение окна.
4. На свободном фоне нажмите правую кнопку мыши или удерживайте палец. Вызовите уведомление и смахните его. В **Журнале** проверьте прокрутку. В меню **Код и JSON** можно забрать параметры.
5. Без мыши: Tab до заголовка, стрелки двигают окно, Alt + стрелки меняют размер, Shift увеличивает шаг. На угловом захвате работают обычные стрелки. Shift + F10 открывает контекстное меню, Escape закрывает его. Выбрать кнопку в доке можно стрелками, запустить действие — Enter или пробелом.

Для переноса в другой проект начните с [маленького примера](../examples/interactive/index.html): он рисует полосы на собственном canvas и даёт переключаться между ними и стандартной текстурой. Реальный фон страницы, другие окна и содержимое экрана библиотека не читает. В [общем API](API.md) описаны материалы, качество и оптика версии 0.2.

<a id="integrate"></a>
## Integrate without the desktop

Serve this checkout over HTTP. The [desktop](../desktop/index.html) is a consumer, not a required shell. The [small example](../examples/interactive/index.html) only needs a static server. With a bundler, run `npm pack` in the checkout, install the resulting local tarball in the consuming project, then import the paths below. These are ESM modules with TypeScript declarations, not global scripts.

Use native, named controls. Give the stage a size before mounting and keep the labels above the engine's canvas layers. Include the stylesheet for each group you mount, not the desktop skin.

```html
<section id="scene" style="height:280px;position:relative;overflow:hidden">
  <button type="button" id="repeat" role="switch" aria-checked="false"
          aria-label="Repeat" data-gf-tooltip="Repeat signal"
          style="position:absolute;top:45%;left:40%;z-index:3"></button>
</section>
```

```js
import 'gravity-field/motion-controls.css';
import 'gravity-field/interactive-visuals.css';
import { MaterialEngine } from 'gravity-field/engine';
import { createLiquidSwitch, createGravityTooltip } from 'gravity-field/interactive-visuals';
import { bindMotionOptics } from 'gravity-field/motion-optics';

const root = document.querySelector('#scene');
const engine = new MaterialEngine({ root, quality: 'auto', material: 'glass' });
const repeat = createLiquidSwitch(root.querySelector('#repeat'), {
  engine, onChange: checked => console.log('Repeat:', checked)
});
const tips = createGravityTooltip(root, { engine });
const caps = bindMotionOptics({ root, engine }); // optional: mount after the switch

function unmount() {
  caps.destroy();
  tips.destroy();
  repeat.destroy();
  engine.destroy();
}
```

No bundler? Use relative imports from `./lib/*.js` and stylesheet links to the repository root instead. Outside an HTTP server, double-clicking an HTML file may block module loading.

<a id="bindings"></a>
## Nine bindings

All factories return a handle with `destroy()`. A shared `engine` is optional: it provides field optics for descendants of its root. Without one you still get DOM interaction, not the full refracting field. Mount once after rendering the markup. Keep the handle. Call `destroy()` **before** removing or replacing that subtree. Never bind two owners to one switch, title grip or scroll rail.

### 1–4 · `gravity-field/interactive-visuals`

Load `gravity-field/interactive-visuals.css` and, for the switch, `gravity-field/motion-controls.css`.

| Component | Mount and markup | Interaction |
|---|---|---|
| Magnetic Dock | `createMagneticDock(root, { engine, onSelect })`. Direct child buttons with distinct `data-value`, a name and optional initial `aria-pressed="true"`. | Arrow keys, Home and End move focus. Activate to call `onSelect(value, button)`. `dock.select(value)` also selects and notifies. |
| Liquid Switch | `createLiquidSwitch(button, { engine, onChange })`. A named native button with `role="switch"` and initial `aria-checked`. | Click, drag or use the keyboard. `toggle.set(true)` changes the state and calls `onChange(checked, button)` if it changed. Do not bind `fluidToggle` again. |
| Gravity Cards | `createGravityCards(root, { engine })`. Use focusable descendants with `data-gf-card`. | Drag cards, then use `cards.reset()` to restore their layout. `cards.set(options)` tunes their world. |
| Gravity Tooltip | `createGravityTooltip(root, { engine })`. Set `data-gf-tooltip="Explanation"` on each trigger. | Hover or focus to reveal; Escape to dismiss. Use `tips.show(trigger)` or `tips.hide()` explicitly. Never rely on a tooltip for the trigger's accessible name. |

### 5–8 · `gravity-field/interactive-overlays`

Load `gravity-field/interactive-overlays.css`. Keep popup panels inside the intended positioned container and use CSS for their natural width. Use separate panels for the two menus.

| Component | Mount and markup | Interaction |
|---|---|---|
| Morphing Menu | `createMorphingMenu(trigger, panel, { engine, onSelect })`. Use a button trigger and a hidden panel of native buttons with `data-value`. | Click or use ↑/↓ to open. Home, End and ↑/↓ move focus. Escape closes the panel. Selection calls `onSelect(value, button)`. |
| Liquid Context Menu | `createLiquidContextMenu(target, panel, { engine, onSelect })`. Make the target keyboard-focusable. | Secondary click, touch hold on a non-interactive area, ContextMenu key or Shift+F10. `menu.open(x, y)` takes viewport CSS pixels, not stage-local coordinates. |
| Elastic Scrollbar | `createElasticScrollbar(scroller, rail, { engine })`. Provide a focusable, height-constrained native vertical scroller and an empty sibling rail of matching height, about 20px wide. | Scroll position belongs to the native element. The binding creates its thumb. Call `scrollbar.refresh()` after content changes. |
| Liquid Notifications | `createLiquidNotifications(root, { engine, duration: 4400, limit: 3 })`. The binding creates a polite live region inside the host. | `const dismiss = notices.push('Saved', { title: 'Scene', duration: 0 })`. Duration is in milliseconds; zero disables auto-dismissal. Call `dismiss()` or `notices.clear()`. The stack limit still applies. |

Menu handles expose `open()`, `close()` and `refresh()`. Place application actions in `onSelect`, not another independent menu toggle. Notification strings are plain text. Keep a persistent status or journal for critical results.

### 9 · Gravity Windows · `gravity-field/interactive-windows`

Load `gravity-field/interactive-windows.css`. The host needs a nonzero height and a positioned containing block. These are DOM panels, not native OS windows.

```html
<div id="workspace" style="position:relative;height:460px;overflow:hidden">
  <section data-gravity-window="log" data-gravity-x="24" data-gravity-y="22"
           data-gravity-width="320" data-gravity-height="220" data-gravity-mass="1.4"
           aria-label="Log">
    <div data-gravity-title aria-label="Move Log">
      Log <button type="button" data-gravity-window-action="minimize">Minimize</button>
    </div>
    <p>Events appear here.</p>
    <div data-gravity-resize aria-label="Resize Log"></div>
  </section>
</div>
<button type="button" id="restore">Show log</button>
```

```js
import { createGravityWindows } from 'gravity-field/interactive-windows';
const workspace = document.querySelector('#workspace');
const windows = createGravityWindows(workspace, { mass: 1.2, inertia: .6 });
const restore = document.querySelector('#restore');
restore.onclick = () => windows.restore('log');
// On unmount: restore.onclick = null; windows.destroy();
```

Add `engine` to the options when the workspace is part of an optical stage. Use unique string IDs. The position attributes are the **top left** of the window in its container. The manager keeps windows in bounds and snaps nearby edges after pointer release. Use `show(id)`, `close(id)`, `minimize(id)`, `maximize(id)`, `restore(id)`, `setOptions(patch)`, `snapshot()` and `reset()`. Snapshot rectangles are layout targets, not instantaneous spring positions. A hidden panel needs an external way back, such as a dock button.

<a id="world"></a>
## MotionWorld: geometry without a renderer

Import `gravity-field/interactive-physics` for motion only. A world has no clock, DOM observer or WebGL context. It models springs, adhesion and soft contact, not a rigid-body or hydrodynamic solver. Keep a separate world per independently managed collection: `sync()` replaces the roster and a binding can clear its world on teardown.

```js
import { createMotionWorld } from 'gravity-field/interactive-physics';

const world = createMotionWorld({
  bounds: { x: 0, y: 0, width: 540, height: 260 },
  attraction: .7, viscosity: .43, inertia: .6
});
world.sync([
  { id: 'a', x: 140, y: 125, width: 112, height: 76, radius: 24 },
  { id: 'b', x: 310, y: 125, width: 112, height: 76, radius: 24, mass: 2 }
]);
world.target('a', { x: 200, width: 136 });
world.kick('a', 180, 0);
const firstFrame = world.step(1 / 60);
console.log(firstFrame.map(({ id, x, y }) => ({ id, x, y })));
```

- **Coordinates.** Targets use the **center** in CSS pixels. Bounds start at the top left. Rotation is radians. A pose includes `vx` and `vy` in px/s. Use distinct stable IDs. Do not feed animated output back as the next resting target.
- **Timing.** Advance with elapsed seconds, not milliseconds. A long step is capped at 0.125 s. In your own loop, render each returned pose, stop once `world.active` is false and wake on new input. `snapshot()` reads without advancing.
- **Parameters.** Relative `mass` defaults to 1 (0.1–20); a shape can override it. Normalized defaults: `attraction` .48, `repulsion` .44, `elasticity` .65, `viscosity` .55 and `inertia` .58. Use `world.set(patch)` for a live update. Values passed as the second argument of `step` also persist. `refraction` belongs to `engine.setOptics({ refraction: .7 })`, not the spring solver.
- **Groups.** Only matching groups affect each other. Numeric `-1` isolates a shape. `pinned: true` holds a shape at its target. A kick is an impulse in nominal mass × px/s, not a forced translation. Nearby objects may share momentum. Rounded bounds approximate overlap; they do not prevent all intersections.
- **Input.** On pointer down, set `{ dragging: id }`. Update with `world.target(id, { x, y })` in local coordinates; set `{ dragging: null }` on release, cancellation or loss of capture. Keep native controls keyboard accessible. For cards, arrows move, Shift increases the step and Home restores the anchor. The scroll rail accepts arrows, Page Up/Down, Home and End.
- **Reduced motion.** The DOM bindings observe `prefers-reduced-motion`. If you run a world alone, pass `reducedMotion: true` yourself: the next step snaps to bounded targets without magnetic offset or inertia. For an explicit static setting, coordinate `engine.setQuality('static')`, `setMotionQuality(root, 'static')` from `gravity-field/motion-controls`, and `windows.setOptions({ reducedMotion: true })`. Stop any repeating signal your app owns. Restore each setting on exit.

<a id="texture"></a>
## What the glass can see

`MaterialEngine` paints either its built-in background or an explicit, origin-clean `CanvasImageSource` into a stage-sized substrate. The shader bends that texture. It does **not** capture arbitrary HTML, a native window, other applications, or the user's desktop. Match the stage aspect ratio if stretching would be distracting.

```js
const image = new Image();
image.src = './textures/field.jpg'; // supply an actual local asset
await image.decode();
engine.setBackdrop(image);

// For a canvas or video, repaint or wait for a decoded frame, then notify:
// engine.setBackdrop(sourceCanvas);         // automatic revision
// engine.setBackdrop(sourceCanvas, ++rev);  // or manage a monotonic revision
// engine.setBackdrop(null);                // return to the built-in texture
```

For remote images set `image.crossOrigin = 'anonymous'` **before** assigning `src`; the image server must allow the request. Do not submit a tainted canvas. A changed texture needs a new revision even when its dimensions do not change. `engine.invalidate()` requests a new layout measurement, not a new texture upload. Only submit video frames the UI needs; stop updates when hidden. The caller owns media playback, streams, blob URLs and image bitmaps. Detach the source before releasing them.

Use a shared `MaterialEngine` per stage, not one per button. The optional `bindMotionOptics` atlas uses a separate renderer for nested thumbs. Mount it after the controls. Budget visible shapes including overlays: Ultra 32, Balanced 28, Eco and Static 16 per field. Eco targets up to 30 FPS, not a guaranteed frame rate. Inspect `engine.stats.mode`, `quality` and `omitted`. Canvas 2D and static rendering preserve usable controls but do not match all WebGL2 optics.

<a id="webview2"></a>
## WebView2 integration checklist

**Integration recipe, not a Windows test result.** The demo is a normal web app. It does not include a native executable, microphone permission handler or automatic host bridge.

1. Run `npm run build` and package only the required web assets under a dedicated read-only folder. Keep the module paths, CSS files and [Liquid Glass license](../third-party/BilalGursen-LiquidGlass-LICENSE.txt) together.
2. After WebView2 initialization, use a [virtual host mapping for local content](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/working-with-local-content#virtual-host-name-mapping) rather than pasting the HTML into a string. For example, with the .NET WebView2 SDK and a host-provided absolute `assetsPath` pointing to the built site:

   ```csharp
   await webView.EnsureCoreWebView2Async();
   webView.CoreWebView2.SetVirtualHostNameToFolderMapping(
       "gravity.example", assetsPath,
       Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind.Deny);
   webView.CoreWebView2.Navigate("https://gravity.example/desktop/index.html");
   ```

3. Keep navigation scoped to trusted content. No native object exposure is needed for the controls. If the host supplies audio, send only a validated level from 0 to 1 to `engine.setAudioLevel(level)`; this method does not open a microphone.
4. Test hardware and fallback modes on the intended Windows runtime. Check keyboard focus, touch, scaling, minimize/restore, reduced motion and resource cleanup. Host transparency does not turn the native desktop into a WebGL texture.

**По-русски:** для WebView2 подключайте отдельную папку со сборкой через виртуальный HTTPS-хост. Видимое за нативным окном содержимое не становится текстурой автоматически. Для анимированного фона передавайте новый кадр через `setBackdrop`. Нативная сборка и проверка на Windows в этот пример не входят.

## Gravity Idle

`createGravityIdle(workspace, { engine, idleMs: 30000, intensity: .65, durationMs: 2500 })` mounts independently of the desktop. It tracks descendants with `data-gravity-window` and expects those windows to be attached to a Material Engine when you want GLSL optics. Call `idle.activate(id)` for application-owned window actions not originating from pointer, keyboard, input or scroll in the window. After reattaching surfaces call `idle.refresh()`; destroy the idle binding before destroying the engine.

`engine.setSurfaceActivity(elementOrId, amount)` applies a local working-state modifier: 0 is the selected material as configured (including custom optics), 1 adds work density and damping. Never change the preset ID to implement an idle transition. The controller schedules the earliest outstanding deadline and draws only across transitions. Reduced motion still respects the deadline, but switches properties without animation. Hidden windows reset to the selected material.

`idle.set({ idleMs, intensity, durationMs, reducedMotion })` updates settings; `idle.settings()` returns the serializable values and `idle.snapshot()` describes each tracked window. In the demo, open **Настройки → Gravity Idle** or export the settings to JSON. Delay can be 5–180 seconds in the demo; the default return transition is 2.5 seconds.
