# Changelog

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

## 0.1.0 · Magnetic glass

Первая сцена с двумя линзами, пружинами, волнами и упрощённой отрисовкой без WebGL2. / Original two-lens playground with springs, ripples and a software fallback.
