# Gravity Themes · 0.5

**RU.** Четыре готовые палитры: Polar, Midnight, Ember и Aurora. Тему можно применить ко всей сцене или к одному элементу. Остальные поверхности сохраняют свою оптику. У локальной темы есть собственные оттенок, непрозрачность и преломление; цвет фона сцены остаётся общим. Чтобы поменять оформление редактора, а не редактируемый образец, привяжите контроллер к отдельной оболочке и её движку. JSON темы и файлы материалов Studio 0.4 не взаимозаменяемы.

**EN.** Scope a palette to a whole scene or to one attached surface. An override has its own tint, opacity and refraction without creating another rendering context. The stage background remains shared. Give editor chrome and the material under edit separate controllers. A theme is a distinct format, not a Studio material preset.

## Integration

```js
import { MaterialEngine } from 'gravity-field';
import { createGravityThemes, GRAVITY_THEMES } from 'gravity-field/gravity-themes';

const root = document.querySelector('#workbench');
const action = root.querySelector('button');
const engine = new MaterialEngine({ root });
const detach = engine.attach(action, { group: -1 });
const themes = createGravityThemes(root, {
  engine, theme: 'midnight', durationMs: 420
});

themes.apply('polar');                         // Stage optics and inherited tokens
themes.apply('ember', action);                 // Only this button
const file = themes.export(action);             // Self-contained JSON string
themes.clear(action);                          // Return to the inherited palette
themes.import(file, action);                   // Throws before mutation on bad input
themes.apply({ ...GRAVITY_THEMES.aurora, name: 'Mint', radius: 16 }, action);

function unmount() {
  themes.destroy();                             // Before detach / engine teardown
  detach();
  engine.destroy();
}
```

The optional engine receives the global mode via `setTheme` and optical targets via `setOptics`. It owns its 0.4 material blend; the controller does not restart this blend on every animation frame. A local override is sampled through `engine.setSurfaceTheme(element, {tint,opacity,refraction})`. Passing `null` to that lower-level hook restores the current material. Attach the node **before** applying the local theme; an unattached node gets tokens only. The controller does not replace the material preset or change physics, lights, particle settings, text, focus or layout.

For CSS-only scopes omit `engine`. Tokens are inherited normally. Bind only the properties your layout owns:

```css
#workbench { color: var(--gf-ink); background: var(--gf-canvas); }
#workbench button {
  color: var(--gf-ink);
  border: 1px solid var(--gf-accent);
  border-radius: var(--gf-radius);
  background: transparent;
}
#workbench button:not([data-gf-drawn]) { background-color: var(--gf-wash); }
```

- `data-gf-theme` is the palette mode (`light` or `dark`), not a preset name. `--gf-accent`, `--gf-ink`, `--gf-canvas` and `--gf-tint` are colors. `--gf-wash` is a translucent wash for an unrendered surface. `--gf-opacity` and `--gf-refraction` are unitless; `--gf-radius` includes px. Layout tokens are deliberately opt-in.
- `get(element?)` and `export(element?)` return the **target**, not a transient color midway through a blend. A scoped target inherits the nearest token scope; distinct attached surfaces never implicitly copy another surface's shader overrides. `clear()` restores the initial global palette. `clear(el)` removes one override. Clear scoped nodes before removing them; call `destroy()` to restore original inline tokens and global optical values and cancel any pending frame.
- A new selection interrupts from the displayed sample. Token and local optics transitions share the existing frame clock (default 420 ms, range 0–3000). Hidden documents, reduced motion and Static skip interpolation. At rest no timer, frame loop, extra canvas or GPU context is owned by this controller.

## File contract

```json
{
  "version": "0.5",
  "theme": {
    "name": "Ember",
    "mode": "dark",
    "accent": "#FFB36B",
    "ink": "#FFF3E7",
    "canvas": "#211614",
    "tint": "#FF9465",
    "opacity": 0.87,
    "refraction": 0.88,
    "radius": 26
  }
}
```

The importer accepts a JSON string up to 4096 UTF-16 code units. All fields are required; unknown fields, CSS expressions, arbitrary URLs, non-finite/out-of-range values and unsupported versions are rejected. Colors use six-digit hex. Name: 1–48 characters, not blank. Opacity/refraction: 0–1. Radius: 0–128 px. If displaying a name, assign it via `textContent`, never HTML. No file or setting is persisted automatically.

Verification: `node --test lib/gravity-themes.test.js`, then `node tests/themes-browser.mjs` with Playwright available. The latter samples a pair of real engine surfaces after warming the scoped shader, in software WebGL2, forced Canvas2D and reduced-motion Static. Its fixture consumes no CSS variables, so pixel deltas come from the optical renderer.
