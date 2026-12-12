# Changelog

## 0.7.0 · Licensing Infrastructure · Unreleased

- **RU:** локальные Gravity Account и Admin, подписанные активации и отзыв,
  короткие токены скачивания, тестовые планы и заказы, резервное восстановление.
- **EN:** adds a loopback-only license issuer, account and admin consoles,
  private package registry, signed artifacts, sandbox plans and encrypted backup.
- No production rollout, public registry, price, release, or payment integration.

## 0.6.0 · Open Core & Licensing · Unreleased

- **RU:** раздельные сборки Free и Pro, экспорт бесплатного набора по списку разрешённых файлов, черновики лицензий и отчёт о происхождении кода.
- **EN:** adds separately staged Free and Pro editions, a clean Free export, and draft licensing and provenance documentation.
- Studio compares editions and offers Pro preview without billing or activation; a separate offline verifier supports signed grants and revocations. Windows Desktop remains experimental. QuietMix stays unchanged.

## 0.5.0 · Developer Experience · Unreleased

- **RU:** SDK и примеры для Vanilla JS/TS, React, Electron, Tauri и WebView2. Темы с независимым оформлением поверхностей; Inspector, опциональные частицы и тактильная отдача.
- **EN:** adds the standalone SDK, host examples, scoped themes, Inspector, opt-in particles and haptics, and distinct RAF/engine/render diagnostics.
- Studio uses its own optical panels, elastic sliders and magnetic controls. Themes for editor and preview are independent. RU/EN portal, local marketplace and a non-billing Free/Pro capability contract. Windows 11 probe has a cross-built x64 test executable; native run pending.
- No changes to QuietMix. No npm publication, billing or GitHub release.

## 0.4.0 · Optical Physics · Unreleased

- **RU:** добавлены Gravity Fusion, Depth, Light, Ripple, Morph и Audio. Эффекты можно включать отдельно. Прежние импорты и Gravity Idle сохранены. Gravity Studio редактирует оптику и физику в реальном времени. Нативный Gravity Desktop доступен как отдельный экспериментальный прототип; аудиодвижок QuietMix не изменялся.
- **EN:** adds independent Fusion, Depth, Light, Ripple, Morph and Audio APIs plus Gravity Studio. Previous imports and Gravity Idle remain available. Native Gravity Desktop is a separate experimental prototype; QuietMix's audio engine is unchanged.
- [API](docs/OPTICAL.md) · [Проверки / Verification](docs/TEST-04.md)

## 0.3.0 · Interactive Physics · Unreleased

**RU**

- [Интерактивный рабочий стол](desktop/index.html) с генератором импульсов, журналом и настройками. Окна можно передвигать и растягивать мышью, касанием или с клавиатуры.
- Девять независимых компонентов: магнитная панель, переключатель, раскрывающееся меню, полоса прокрутки, карточки, уведомления, окна, контекстное меню и подсказки.
- `MotionWorld` рассчитывает движение и изменение размеров без DOM и WebGL. Можно менять массу, притяжение, отталкивание, вязкость, упругость и инерцию. Для движения без колебаний есть `reducedMotion`.
- [Пример со своей текстурой](examples/interactive/index.html) и [руководство](docs/INTERACTIVE.md), включая границы применения в WebView2.

**EN**

- A browser desktop with movable, resizable windows, a pulse generator, event log and live settings.
- Nine independent bindings for a dock, switch, menu, scrollbar, cards, notifications, windows, context menu and tooltips.
- Renderer-free `MotionWorld` with coupled springs, bounded motion, per-body mass, group isolation, impulses and reduced motion.
- An explicit canvas-texture example and integration notes. Existing 0.2 entry points are still available.

## 0.2.0 · Material Engine

**RU**

- Кнопки, карточки, тумблеры, ползунки, меню, навигация, модальные панели и собственные контейнеры можно подключать к общей сцене. Для содержимого браузерного модального окна используется сцена внутри него.
- Магнитные группы, передача импульса, эластичное нажатие, перемещение и смена контура. Режимы Glass, Ferrofluid и Elastic Gel можно менять без перезапуска.
- Адаптация исходного GLSL для групп поверхностей, выпуклых полигонов и волн. Фон задаёт приложение, произвольный DOM не захватывается.
- Ultra, Balanced, Eco, Static, автоматический выбор между Balanced и Eco, остановка при бездействии и поддержка уменьшенного движения.
- Галерея, редактор параметров, темы, показ активного рендерера и FPS, экспорт JSON и примера кода. Микрофон выключен по умолчанию.
- Отдельные точки импорта, объявления TypeScript и примеры Vanilla JS и React. Локальная упаковка через `npm pack`, без публикации.

**EN**

- Attach multiple native controls to a shared scene, including cards, switches, ranges, menus, navigation, dialog contents and custom containers.
- Magnetic groups, impulse transfer, press and drag deformation, geometry updates and transitions between Glass, Ferrofluid and Elastic Gel.
- Specialized upstream GLSL for surface groups, convex polygons and ripples over explicit textures. No automatic capture of arbitrary DOM.
- Four quality budgets, adaptive Balanced/Eco selection, idle scheduling and reduced-motion support.
- Component gallery, parameter editor, themes, renderer/FPS readout, JSON and code export. Audio input remains opt-in.
- ESM entry points, TypeScript declarations, Vanilla JS and React examples. Local packaging only.

**Migration.** Keep an existing two-lens integration on `gravity-field/legacy/physics` and `gravity-field/legacy/renderer`, or replace its draw loop with `MaterialEngine` and attach each element. The new renderer consumes a shape array, not the old `a` and `b` pair.

### 0.2 follow-up · Gravity Motion

**RU.** Добавлен отдельный модуль анимации без WebGL: четыре формы сигнала, контроль частоты и амплитуды, вязкости и упругости. Движение можно применять к элементу или получать параметры каждого кадра. Новые привязки управляют индикатором вкладок, ползунками, тумблерами, меню, диалогами и переходами между раскладками. Оптика бегунков подключается отдельно. Добавлены редактор движения и [самостоятельный пример](examples/motion/index.html).

**EN.** Standalone waveform motion runs without importing a renderer. Drive a DOM element or consume frame data, tune the spring in the new lab view and inspect lag in the standalone example. Added bindings for tabs, ranges, switches, menus, dialogs and layout transitions. The optical thumb adapter is optional.

## 0.1.0 · Magnetic glass

Первая сцена с двумя линзами, пружинами, волнами и упрощённой отрисовкой без WebGL2. / Original two-lens playground with springs, ripples and a software fallback.

### 0.2 follow-up · UI Refinement

**RU.** Четыре формы волны объединены общей стеклянной дорожкой. Активная капсула перемещается на пружине, деформируется по инерции и преломляет фон. Бегунок ползунка увеличивается и становится прозрачнее при захвате, а заполнение дорожки остаётся под его центром. Обновлённые тумблеры используют тот же визуальный язык. Клавиатурное и сенсорное управление сохранены.

**EN.** The four waveforms share one glass rail. A spring drives the refractive active capsule, with deformation following its motion. Range thumbs grow and become clearer while held; the fill stays aligned to the thumb center. Switches use the same material vocabulary. Keyboard and touch interaction are preserved.

### 0.3 preview · Gravity Idle

**RU.** Генератор получил внутреннюю прокрутку и видимую нижнюю панель с «Повтором» и «Импульсом», в том числе в коротком горизонтальном окне. При вводе окно темнеет и уменьшает деформацию; через 30 секунд покоя оно за 2,5 секунды возвращает свойства выбранного материала. Таймеры независимы, время и плотность меняются в настройках.

**EN.** The generator body scrolls independently while Repeat and Pulse stay inside the window. Each window has its own interaction deadline and a Gravity Motion transition into or out of the selected material's working state. The original Glass, Ferrofluid or Elastic Gel preset is never replaced. Idle delay and working density are adjustable.

### 0.3 preview · Performance & Fluid Motion

**RU.** Один JavaScript-кадр на окно браузера, без отдельного цикла в покое. Геометрия обновляется локально; оптика ограничивает работу областью стеклянных поверхностей. Balanced и Ultra больше не упираются в программный лимит 60 Гц. Диагностика показывает интервалы кадров, работу движка и доступные GPU-метрики. Реальные измерения и ограничения в [отчёте](docs/PERFORMANCE.md).

**EN.** The stage, motion bindings and optical overlay share one demand-driven JavaScript frame queue. The renderer avoids unrelated geometry and glass-free pixels, and reports GPU timing only when supported. Balanced and Ultra follow the host display cadence without a hard 60 Hz cap. See the [benchmark report](docs/PERFORMANCE.md) for what was and was not verified.
