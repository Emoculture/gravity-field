# Gravity Field

**RU** · Библиотека для живых поверхностей в веб-интерфейсе. Две кнопки притягиваются, образуют перемычку и расходятся с инерцией. Клик пускает волну, которая изгибает линии фона. При этом надписи, фокус и обработчики остаются у настоящих HTML-элементов.

**EN** · A material engine for native HTML controls. Bring two buttons together to form a liquid bridge, let go to transfer momentum, or send a ripple through the refracted background. Labels, keyboard focus and interactions stay in the DOM.

[Онлайн-лаборатория (приватная)](https://gravity-field-lab.emoculture144.chatgpt.site/) · [Тесты и производительность](docs/TEST-REPORT.md) · [API](docs/API.md) · [Vanilla JS](examples/vanilla/index.html) · [Motion](examples/motion/index.html) · [React / TSX](examples/react/MaterialPanel.tsx) · [Changelog](CHANGELOG.md)

## 0.7.0 · Licensing Infrastructure · только локальный стенд / local pilot

Отдельные Gravity Account и Gravity Admin, выдача и отзыв индивидуальных и
командных лицензий, локальный реестр с подписанными пакетами, TOTP и
шифрованное восстановление. Цены не заданы; тестовые заказы не подключены к оплате.
Юридическая приёмка и Gravity Desktop: **NOT VERIFIED**.

[Запуск / Run locally](docs/LICENSING-INFRA-07.md) · [Отчёт безопасности / Security report](docs/SECURITY-07.md)

## 0.6.0 · Open Core & Licensing · ветка разработки / development branch

Gravity Field Free и Pro используют общее ядро. Free собирается отдельно и не
загружает коммерческие расширения. В приватной Studio есть сравнение версий,
статус лицензии и предпросмотр Pro без активации. QuietMix не изменялся.

Free staging is designed for MIT distribution; Pro commercial terms remain
drafts. No packages, public repository, payments, or releases have been published.

- [Архитектура, таблица версий и сборки / Open Core](docs/OPEN-CORE-06.md)
- [Аудит лицензий / Provenance audit](LICENSE_AUDIT.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
- [Лицензирование / Licensing security](docs/LICENSING-SECURITY-06.md) · [Приёмка / Verification](docs/TEST-06.md)

## 0.5.0 · Developer Experience · ветка разработки / development branch

Gravity Studio теперь использует Gravity Field не только на холсте. Свой материал
редактора применяется к панелям и инструментам независимо от линз. Панели можно
поменять местами и настроить их ширину, шкалу — увеличить и прокрутить, ключевые
кадры — двигать мышью, касанием или клавиатурой.

The SDK can be imported without the demo. This branch adds scoped themes,
Inspector, opt-in particles and haptics, and a local-only feature/marketplace
prototype. The older pages and public imports remain compatible.

- [Портал / bilingual developer portal](portal/index.html) · [SDK](docs/SDK.md)
- [Studio](studio/index.html) · [Локальный каталог / local catalog](marketplace/index.html)
- [Gravity Desktop: Windows test build](docs/DESKTOP-05.md) · [Приёмка / verification](docs/TEST-05.md)
- [Third-party notices / лицензии](docs/LICENSES-05.md) · [Free & Pro](docs/TIERS.md)

## 0.4.0 · Optical Physics · ветка разработки / development branch

Gravity Studio позволяет собрать собственный материал: меняйте слои стекла, освещение, натяжение перемычки, движение и отклик на звук, затем сохраните пресет или экспортируйте его. Внешний вид и физика настраиваются отдельно. Аудиоанализ по умолчанию выключен; старая лаборатория и браузерный рабочий стол остаются доступны.

Gravity Studio is the material editor for 0.4. Tune layered optics, light, fusion, ripples and motion in an interactive scene, then export presets or integration code. The optional audio adapter accepts explicit local inputs or host-provided metrics. The Windows capture work is a separate technical prototype, not part of QuietMix.

- [Gravity Studio: исходники / source](studio/index.html), локально / locally: `npm start` → `http://127.0.0.1:4173/studio/`.
- [Optical modules / оптика и API](docs/OPTICAL.md) · [Gravity Desktop: ограничения / limits](docs/DESKTOP-OPTICAL.md) · [Приёмка / verification](docs/TEST-04.md).

## 0.3.0 · Interactive Physics · в разработке / preview

[Онлайн-рабочий стол / Live desktop (приватный)](https://gravity-field-lab.emoculture144.chatgpt.site/desktop/) · [Исходники демо / Desktop source](desktop/index.html) · [Интеграция и API / Guide](docs/INTERACTIVE.md) · [Минимальный пример / Example](examples/interactive/index.html) · [Проверки 0.3 / Verification](docs/TEST-03.md)

Откройте **Настройки** в нижней панели, увеличьте массу и перетащите окно за заголовок. Сравните, как оно тормозит при разной вязкости. Затем выберите другую карточку материала и нажмите **Импульс**. Это браузерная сцена, а не доступ к окнам вашей ОС.

Try nine standalone bindings on a simulated desktop: **Magnetic Dock**, **Liquid Switch**, **Morphing Menu**, **Elastic Scrollbar**, **Gravity Cards**, **Liquid Notifications**, **Gravity Windows**, **Liquid Context Menu** and **Gravity Tooltip**. The new `MotionWorld` solver also runs without a browser or renderer. This is a development branch, not an npm or GitHub release.

**Gravity Idle:** окно темнеет при работе, а в покое плавно возвращает выбранный материал. Настройки таймера и плотности доступны на рабочем столе. Окно генератора прокручивается внутри, а «Повтор» и «Импульс» остаются в нижней панели. [Интеграция](docs/INTERACTIVE.md#gravity-idle) · [Проверки](docs/TEST-IDLE.md)

На рабочем столе кнопка **Диагностика** показывает частоту подачи кадров, интервал и p95, работу движка на CPU и время GPU при наличии браузерного таймера. Это не общесистемные показатели. [Замеры до и после](docs/PERFORMANCE.md).

## 0.2.0 · Material Engine

Вместо специальной сцены с двумя линзами теперь можно подключать элементы своей страницы к общему холсту. У **Glass** хорошо видна оптика, у **Ferrofluid** шире перемычка и сильнее притяжение, а **Elastic Gel** дольше колеблется после отпускания. Сменить материал можно во время движения.

Version 0.2 replaces the two-lens constraint with a shared canvas for multiple UI surfaces. **Glass** emphasizes refraction, **Ferrofluid** pulls neighbors together more strongly, and **Elastic Gel** rebounds with less damping. Switch presets mid-motion. The original 0.1 renderer and physics remain available under `gravity-field/legacy/*`.

### Gravity Motion

Нужны только анимации? Импортируйте `gravity-field/motion`. Этот модуль не загружает WebGL или GLSL. В разделе **Движение** выберите форму сигнала, задайте частоту и амплитуду, затем нажмите **Запустить**. В [отдельном примере](examples/motion/index.html) видно, как пружина догоняет цель.

For motion without a renderer, import `gravity-field/motion`. The [standalone example](examples/motion/index.html) plots the target and spring response. For animated tabs, sliders, switches, layout and dialogs use `gravity-field/motion-controls` with its stylesheet. Optics for the selected tab capsule, slider thumbs and switches are a separate, optional adapter; without it, motion and native semantics still work.

```js
import { createMotion } from 'gravity-field/motion';

const bob = createMotion(document.querySelector('#indicator'), {
  waveform: 'sine', amplitude: 18, frequency: 0.6
});
// On unmount: bob.destroy();
```

### Запуск / Run locally

Нужны Node.js, npm и Python 3. Для лаборатории не требуется установка зависимостей. / Use Node.js, npm and Python 3. No runtime packages or API keys required.

```sh
npm start
# http://127.0.0.1:4173/
# http://127.0.0.1:4173/desktop/
# http://127.0.0.1:4173/studio/
# http://127.0.0.1:4173/portal/
# http://127.0.0.1:4173/examples/interactive/
# http://127.0.0.1:4173/examples/vanilla/
# http://127.0.0.1:4173/examples/motion/
```

1. **Поле** → **Ferrofluid** → **Свести**. Нажмите **Импульс** и разведите линзы. Перемещать их можно и стрелками после Tab.
2. **Компоненты** → смените форму, подвигайте амплитуду, откройте окно. Сравните с **Elastic Gel**.
3. **Код** → скопируйте пример подключения или скачайте JSON. Для автоматической реакции на голос отдельно включите микрофон на HTTPS или localhost.

On the Russian-language lab, open **Поле** (Field), choose Ferrofluid, then **Свести** (Bring together) and **Импульс** (Pulse). Drag the lenses apart or focus one and use the arrow keys. **Компоненты** opens the component gallery. **Код** exports a snippet or JSON. Microphone input is off by default; the engine itself only accepts a normalized level.

### Подключение / Integrate

Пакет локальный, не опубликован в npm. Из корня репозитория запустите `npm pack`, затем установите архив в своём проекте. / This package is local and unpublished. Run `npm pack` here, then install the tarball in the consuming app:

```sh
npm install /path/to/gravity-field-0.5.0.tgz
```

```html
<section id="stage" style="display:grid;place-items:center;height:260px;overflow:hidden">
  <button id="sample" style="background:transparent;color:white;border:0;padding:16px 36px">
    Pulse
  </button>
</section>
```

```js
import { MaterialEngine } from 'gravity-field/engine';
import { button } from 'gravity-field/components';

const root = document.querySelector('#stage');
const field = new MaterialEngine({ root, material: 'glass', quality: 'auto' });
const detach = button(field, root.querySelector('#sample'), { shape: 'capsule' });
field.setPhysics({ elasticity: 0.8 });
field.pulse(root.clientWidth / 2, root.clientHeight / 2);

// On unmount:
// detach();
// field.destroy();
```

Без сборщика используйте относительные пути `./lib/engine.js` и `./lib/components.js`, как в примере Vanilla. / Without a bundler, use the relative ES module paths in the Vanilla example. The React example imports your application's existing React, not a second bundled copy.

### Границы технологии / Limits

- Оптика WebGL2 преломляет **явно заданную текстуру** или встроенный фон, а не произвольную страницу. Передавайте чистый локальный canvas либо изображение с разрешённым CORS. Анимированный источник обновляйте через `setBackdrop`. / WebGL2 samples the provided image or canvas, not arbitrary DOM pixels. A changing texture needs a new revision. Cross-origin content requires permission.
- Режимы Ultra, Balanced, Eco и Static задают бюджет отрисовки. Авто переключается между Balanced и Eco. `prefers-reduced-motion` выбирает Static. Упрощённая графика Canvas 2D не повторяет все эффекты шейдера. / Four quality budgets, automatic Balanced/Eco selection and reduced-motion support. The Canvas 2D fallback does not reproduce full shader optics.
- Прямоугольники со скруглениями, капсулы, круги и выпуклые многоугольники. Это визуальная модель с пружинами, не гидродинамический расчёт. / Supports rounded boxes, capsules, circles and convex polygons. This is a spring-based visual model, not a fluid dynamics solver.

### Проверки и сборка / Checks and build

```sh
npm test                        # Node unit tests
npm run build                   # static laboratory in dist/
npm pack --dry-run              # inspect package contents
# Optional browser suite, from a development checkout:
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:browser
npm run test:motion
npm run test:desktop
```

Проверки Node не измеряют скорость GPU. Показываемый FPS относится к отрисованным кадрам; в покое отрисовка останавливается. / Node tests do not benchmark the GPU. The lab reports rendered frames while active; at rest the loop sleeps.

### Происхождение / Attribution

Оригинальные `VERTEX` и `FRAGMENT` взяты из [QuietMix 1.0.2](https://github.com/Emoculture/QuietMix/blob/b7b983de2f8e17abf4f2a705273a21024f0e174e/ui/vendor/engine.ts), upstream [bilalgursen/liquid-glass @ 03e26e0](https://github.com/bilalgursen/liquid-glass/tree/03e26e0836357ade7931f55cb4a11cfe9c92076c). Исходные строки остаются в [lib/liquid-glass.js](lib/liquid-glass.js); адаптация GLSL для групп поверхностей вынесена в [отдельный модуль](lib/material-renderer-shader.js). Микшер не требуется.

Liquid Glass © 2026 Bilal Abdullah Gürşen, MIT. Keep the [upstream license notice](third-party/BilalGursen-LiquidGlass-LICENSE.txt) with redistributed shader code. It covers the upstream work; no separate distribution license for Gravity Field itself is implied.
