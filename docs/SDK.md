# Gravity SDK · 0.6

**Одна сцена, один владелец.** SDK связывает обычные DOM-элементы с Material Engine. Текст, обработчики, фокус и доступность остаются у приложения. Для работы не нужны Studio, Portal, React, сеть, микрофон или доступ к экрану.

**One stage, one owner.** The SDK binds existing DOM controls to the shared material renderer. Keep native input semantics and your own styles. No Studio, React or privileged host bridge is required. [Live example source](../examples/sdk/index.html) · [Types](../sdk/index.d.ts) · [License inventory](LICENSES-05.md)

## Запуск / Quick start

В корне исходников: `npm start`, затем [открыть пример](http://127.0.0.1:4173/examples/sdk/). Нажмите **Bring closer**, **Pulse**, смените материал и нажмите **Unmount**. Оба холста исчезнут. **Mount** создаст новую сессию в том же контейнере. Не используйте `file://` для ES-модулей.

For an app that only needs the Free SDK, build it in a fresh directory, pack that directory, and install the resulting local archive. Never use a package from the monorepo root as a Free export. Existing pre-0.6 integrations may keep the legacy import path. Pro uses the same SDK via `@gravity-field/pro/sdk`.

```sh
out="$(mktemp -d)"
npm run build:free -- "$out/free"
(cd "$out/free" && npm pack --ignore-scripts)
# In the consumer, install the archive emitted under "$out/free".
# Import createGravity from '@gravity-field/free/sdk'.
```

This stages a private MIT candidate; it does not publish to npm. Without a bundler use the relative ES modules in [main.js](../examples/sdk/main.js). See [edition boundaries](OPEN-CORE-06.md).

```html
<section id="panel" style="height:260px;display:grid;place-items:center;overflow:hidden">
  <button type="button" style="height:56px;padding:0 28px;border-radius:28px;background:#17161544;color:white;border:1px solid #fff6">
    Pulse
  </button>
</section>
```

```js
import {createGravity} from 'gravity-field/sdk';

const root = document.querySelector('#panel');
const button = root.querySelector('button');
const life = new AbortController();
const field = createGravity({root, signal:life.signal, quality:'auto'});
const surface = field.attach(button, {kind:'button', shape:'capsule'});
button.addEventListener('click', () => {
  field.engine.pulse(root.clientWidth / 2, root.clientHeight / 2);
}, {signal:life.signal});

field.configure({material:'elastic-gel', physics:{elasticity:.76}});
surface.move(16, 0); // target offset in CSS pixels, not a velocity
// In the view's unmount callback: life.abort().
// To remove just the material early: surface.detach().
```

## Контракт / Ownership

- `createGravity({root, ...})` creates a [MaterialEngine](API.md) and reserves that stage for a single SDK session. Options are [EngineOptions](../lib/engine.d.ts) plus `optics` overrides and an optional `AbortSignal`. Provide a measurable root and descendants in the same document. If providing `canvas`, place it inside the root first and dedicate it to rendering. The SDK restores its inline styles and accessibility attribute, not its old pixel data.
- `attach(element, options)` returns a handle, **not** the bare function returned by `engine.attach`. Choose `kind`: `button`, `card`, `slider`, `switchControl`, `menu`, `navigation`, `modal`, or `container` (default). The [bindings](../lib/components.js) supply geometry defaults and refresh events, not click handlers. Give controls a translucent background when rendered and an opaque fallback otherwise. Keep CSS translation, rotation, scaling and the z-index of attached elements under engine control.
- `handle.id` and `handle.active` identify a binding. `update({radius, shape, vertices, rotation, group, draggable, direct})` patches geometry. `move(x,y)` sets offset from the DOM anchor, not an incremental delta. Values are CSS pixels; rotation is radians. `detach()` is idempotent. Stale handles return false for updates and moves, even after the same ID is rebound. Detach dynamic rows when removing them.
- `configure(patch)` updates material, theme, quality, physics, optics, opticalPhysics, fusion, particles and backdrop. Omitted values remain unchanged, **except** switching to another material restores that preset's physics/optics before applying any explicit overrides. Pass `false` for fusion or particles to turn them off; `null` for backdrop restores the procedural field. A changed image requires a fresh revision via `field.engine.setBackdrop(source, revision)`. Only origin-clean image sources work reliably. There is no arbitrary DOM or desktop capture.
- `field.stats` reports the latest engine sample; render submissions do not establish monitor refresh or native frame presentation. To own a companion listener, call `field.own(field.engine.subscribe(stats => console.log(stats.mode)))`. The returned function disposes it early. For a companion object use `field.own(() => companion.destroy())`.
- `field.destroy()` or abort releases registered synchronous cleanups in reverse order, then destroys the engine. A failing cleanup does not skip the rest: explicit destruction reports an `AggregateError` afterward. Keep abort handlers exception-free. Don't destroy the underlying engine separately. The session doesn't own externally supplied streams, images or unrelated page handlers. Never pass a pre-aborted signal.
- See [feature access](TIERS.md) before enabling optional effects. This facade is a lifecycle helper, not a payment processor or a security boundary. [Particles](PARTICLES.md), [optical settings](OPTICAL.md) and [input bindings](INTERACTIVE.md) have separate controls. Reduced motion is respected by the engine; WebGL2 fallback does not reproduce all GPU effects.

## TypeScript / React

[Typed vanilla mount](../examples/sdk/typescript.ts) uses `GravitySession` and `GravityPatch`. TypeScript should resolve ESM exports (NodeNext or Bundler, ES2022 + DOM). [ReactPanel.tsx](../examples/sdk/ReactPanel.tsx) uses the **optional** `gravity-field/sdk/react` entry. Supply React 18+ in the host, plus matching types for TSX. The package root and `gravity-field/sdk` do not import React.

```tsx
const {rootRef, gravity} = useGravity({quality:'auto'});
const actionRef = useGravitySurface(gravity, {kind:'button', radius:24});
// render <section ref={rootRef}><button ref={actionRef}>…</button></section>
```

Import both hooks from `gravity-field/sdk/react`. They attach after commit; `gravity` starts as `null`. Use a client component, pass immutable setting records, and let React clean up. Replacing the root or canvas recreates the session; changing a surface kind or ID rebinds that surface. Other option changes patch it. Supply explicit reset values rather than deleting fields. For unrelated side effects follow [React's setup/cleanup pattern](https://react.dev/reference/react/useEffect).

## Desktop host recipes · no web server in production

Сначала подготовьте отдельную папку **вне исходников**:

```sh
node examples/sdk/stage.mjs ../gravity-ui
```

The folder must not exist yet. [stage.mjs](../examples/sdk/stage.mjs) copies an explicit set of ES modules, CSS, HTML and the shader notice. The browser entry is `/examples/sdk/index.html`. **Map this folder only**, not the checkout, home directory or project secrets. Each recipe renders the app's own scene, not other windows. These are host integrations, not three prebuilt executables.

1. **Electron.** In an Electron development environment run `electron examples/sdk/electron.cjs ../gravity-ui`. [The main script](../examples/sdk/electron.cjs) registers a [local protocol](https://www.electronjs.org/docs/latest/api/protocol), allowlists paths, and disables popups, navigation and permissions for its own session. No preload, Node integration or renderer file API. When embedding into another app, isolate the session rather than changing the default session of an existing product. [Security guide](https://www.electronjs.org/docs/latest/tutorial/security).
2. **Tauri 2.** In a [Tauri project](https://v2.tauri.app/start/create-project/), stage into `<project>/gravity-ui`, alongside `src-tauri`. Merge [these config fields](../examples/sdk/tauri.conf.json) into the existing `src-tauri/tauri.conf.json`, preserving the identifier, bundle and app-specific settings. Remove any template dev server URL or frontend build hooks for this isolated example. With the [static frontend](https://v2.tauri.app/reference/config/#frontenddist) configured, run the project's Tauri dev command, e.g. `npm run tauri dev`. No IPC commands, plugins or filesystem permissions are needed.
3. **Windows WebView2 · WinForms.** Reference Microsoft.Web.WebView2 and install the matching runtime. Include [WebView2Host.cs](../examples/sdk/WebView2Host.cs) in your app. After the control is shown, on the UI thread, call `await WebView2Host.LoadAsync(webView, absoluteStagedPath);` once, handle initialization failures and dispose the control with the form. It uses [virtual host mapping](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/working-with-local-content#loading-local-content-by-using-virtual-host-name-mapping), not a CORS bypass or a host object. `gravity.example` is a local alias, not a remote service.

## Проверки / Verification

`npm run test:sdk` runs the Playwright lifecycle checks (`sdk/lifecycle-browser.mjs`) in the source checkout. Provide Playwright and its Chromium or set `CHROMIUM_PATH`. By default this checks software WebGL2; `GF_HARDWARE=1` omits software-renderer flags but does not guarantee hardware acceleration. To test staged files instead, pass the staged path as the first argument. For the optional React pass, bundle `sdk/react-check.tsx` in a project with React, React DOM, esbuild and the SDK installed, preserving its relative path to the React example. Set `SDK_REACT_BUNDLE` to the resulting browser script.

Confirmed in Linux Chromium: staged local resources, both canvases, material selection, two controls, unmount/remount, host-owned canvas restoration, abort, stale handles and callbacks that throw. A packed consumer imported the core without React, compiled TypeScript and ran the React 19 StrictMode example. **Not run**: native Electron, Tauri or Windows WebView2. In each real host, check the rendering label, activation by keyboard, resizing and repeated Mount/Unmount without extra canvases; verify no remote requests and close the window. Browser checks do not certify a desktop runtime, GPU driver or native packaging.
