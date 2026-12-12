# Gravity Field Free / Бесплатное ядро Gravity Field

Источники тестовой сборки. Публичное распространение пока не одобрено: проверьте `LICENSE` перед дистрибуцией.
Private test-build source. Public redistribution has not been approved; check `LICENSE` before distribution.

## Запуск / Start
Run `python3 -m http.server 4173 --bind 127.0.0.1` from this folder, then open http://127.0.0.1:4173/.
Open in a WebGL2-capable modern browser; a static/reduced-motion fallback is available.

The standalone Studio exposes base optics and themes, native accessible controls,
ripple, adjustable single-source pointer/rim lighting, a basic spring-driven radius morph, and local preset copying. It
does not fetch an entitlement endpoint, download additional effects, or capture
audio or the desktop. Free works even with no other edition installed.

```js
import {createGravity} from './sdk/index.js';
const field = createGravity({root: document.querySelector('#stage')});
field.attach(document.querySelector('.card'), {kind:'card'});
// When unmounting: field.destroy().
```

The dependency-free SDK entry point supports Vanilla JS and TS. The optional
`./sdk/react` import requires your own React >=18; React is not bundled.
Copyright and permission notices: `LICENSE` and `third-party/`.
