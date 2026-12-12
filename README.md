# Gravity Field

Экспериментальная дизайн-система для веба. У двух стеклянных поверхностей есть инерция: если подтянуть одну к другой, между ними возникает перемычка. Разведите их, и она растянется и разорвётся. Всплеск меняет преломление света, а не только цвет стекла.

**English.** An experimental, standalone web playground for magnetic glass. Drag two lenses together, tune the spring response and refraction, or reuse the physics without the demo. This is not a QuietMix update.

[Интерактивная лаборатория](https://gravity-field.emoculture144.chatgpt.site/)

## Запуск

Нужен Python 3. Из корня проекта запустите статический сервер, установка пакетов не нужна:

```sh
npm start
# или напрямую без npm:
python3 -m http.server 4173 --bind 127.0.0.1
```

Откройте [localhost:4173](http://localhost:4173/). Запускайте по HTTP, а не двойным щелчком по HTML: браузеру нужно загрузить ES-модули.

Попробуйте пресет **«Феррожидкость»**. Перетащите B к A (или нажмите «Слияние»), нажмите **«Импульс»**, затем резко отведите B. Сравните с **«Штилем»**. Управление без мыши: Tab для выбора образца, стрелки для перемещения и пробел для импульса.

## Как устроен материал

База — [движок из QuietMix 1.0.2](https://github.com/Emoculture/QuietMix/blob/b7b983de2f8e17abf4f2a705273a21024f0e174e/ui/vendor/engine.ts). В [файле UPSTREAM микшера](https://github.com/Emoculture/QuietMix/blob/b7b983de2f8e17abf4f2a705273a21024f0e174e/ui/vendor/UPSTREAM) зафиксирован [bilalgursen/liquid-glass, ревизия 03e26e0](https://github.com/bilalgursen/liquid-glass/tree/03e26e0836357ade7931f55cb4a11cfe9c92076c), MIT, © 2026 Bilal Abdullah Gürşen. Это WebGL2 и GLSL, а не размытие CSS. Windows-приложение и его аудиодвижок для работы не нужны.

[lib/liquid-glass.js](lib/liquid-glass.js) содержит исходные тексты шейдеров `VERTEX` и `FRAGMENT` без изменений. [lib/renderer.js](lib/renderer.js) расширяет фрагментный шейдер перед компиляцией для плавного объединения линз и волн. Стекло преломляет текстуру фона сцены, а не произвольный DOM под холстом. Для своего фона измените `paintSubstrate()` в адаптере. При переносе сохраните [уведомление MIT](third-party/BilalGursen-LiquidGlass-LICENSE.txt).

## Компоненты

Базовые стили лежат в `components.css`: подключайте его отдельно, проектные цвета можно переопределить токенами `--gf-*`. `field.css` оформляет только лабораторию.

Подключите [field.css](field.css) и задайте `data-theme="dark"` или `data-theme="light"` на `<html>`. В таблице стилей есть глобальные правила для страницы: при встраивании в существующее приложение перенесите переменные темы и только нужные селекторы.

```html
<article class="gf-card specimen-card">
  <button type="button" class="gf-button">Импульс</button>
  <button type="button" class="gf-switch" role="switch"
          aria-checked="false" aria-label="Щадящий режим"><span></span></button>
  <input class="gf-range" type="range" min="0" max="100" value="50"
         aria-label="Вязкость">
  <details class="gf-menu">
    <summary class="gf-button">Пресеты</summary>
    <div class="menu-items"><button type="button">Штиль</button></div>
  </details>
</article>
```

Классы отвечают за внешний вид, не за логику. При нажатии переключателя меняйте `aria-checked`, при событии `input` ползунка обновляйте `--fill` в процентах. Для физики делите значение на 100. Привязка событий к сцене показана в [app.js](app.js). Не подключайте весь файл к странице без соответствующей разметки.

## Физика без интерфейса

Скопируйте [lib/physics.js](lib/physics.js). Модуль не зависит от DOM. Создавайте пружины один раз, а не на каждом кадре.

```js
import { Spring, FieldPair } from './lib/physics.js';

const size = new Spring(48);
const pair = new FieldPair();
size.target = 72;

function update(dt, a, b, pointer = null, dragging = null) {
  const elasticity = 0.6, viscosity = 0.45;
  const radius = size.step(dt, elasticity, viscosity);
  const state = pair.step(dt, {
    a, b, pointer, dragging, radius, attraction: 0.8, elasticity, viscosity
  });
  return { ...state, radius };
}
```

- `dt` — время между кадрами в секундах. Для мгновенного перехода `size.snap(72)` сбрасывает скорость.
- `a`, `b` — целевые центры в формате `[x, y]` в CSS-пикселях от левого верхнего угла сцены. Передавайте именно цели, а не результат предыдущего кадра, иначе притяжение накопится.
- При перетаскивании обновляйте соответствующую цель и передавайте `dragging: 0` или `1`. При отпускании верните `null`. `pointer` отвечает за притяжение к курсору.
- `step` возвращает текущие центры и `bond` от 0 до 1 — степень соединения. Притяжение определяет силу сближения, вязкость гасит колебания, упругость ускоряет возврат. Все три параметра в диапазоне 0…1. Преломление меняет оптику, а не траекторию.

## Своя сцена

Поместите в HTML `<canvas id="sample" style="width:100%;height:280px"></canvas>`. Добавьте этот код в тот же ES-модуль, что и `update` выше. В примере B движется к указателю; при уходе курсора линза возвращается на пружине.

```js
import { GravityRenderer } from './lib/renderer.js';

const canvas = document.querySelector('#sample');
const renderer = new GravityRenderer(canvas);
let pointer = null, last = performance.now(), frame;

canvas.onpointermove = e => {
  const box = canvas.getBoundingClientRect();
  pointer = [e.clientX - box.left, e.clientY - box.top];
};
canvas.onpointerleave = () => { pointer = null; };

function draw(now) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const a = [width * 0.32, height / 2];
  const b = pointer ?? [width * 0.68, height / 2];
  const state = update((now - last) / 1000, a, b, pointer, pointer ? 1 : null);
  last = now;
  renderer.draw({
    ...state, width, height, dpr: window.devicePixelRatio || 1,
    time: now / 1000, theme: 'dark', quality: 'eco', refraction: 0.76,
    pointer, wave: null, sound: 0, pressure: [0, 0], grow: [1, 1]
  });
  frame = requestAnimationFrame(draw);
}
frame = requestAnimationFrame(draw);

function unmount() {
  cancelAnimationFrame(frame);
  canvas.onpointermove = canvas.onpointerleave = null;
  renderer.destroy();
}
```

При удалении компонента вызовите `unmount()`. Для тач-интерфейса с захватом указателя используйте обработчики из демо. В реальном приложении останавливайте цикл в покое. `wave` принимает `[x, y, возрастВСекундах]`, `sound` — нормализованную амплитуду 0…1. Источник сигнала выбирает приложение. Для каждой линзы задайте силу нажатия в `pressure` (0…1) и множитель размера в `grow` (1 — обычный размер). Если `draw()` вернул `false`, проверьте размеры и доступность холста.

## Нагрузка и приватность

- `renderer.mode` показывает фактический режим: `webgl2` или `canvas2d`. Без WebGL2 доступен упрощённый рисунок Canvas 2D, не эквивалентный GLSL по качеству оптики. Если и он недоступен, демо переключается на схему SVG. Режим указан в верхнем углу камеры.
- В демо **«Щадящий режим»** снижает разрешение и частоту отрисовки. При системном `prefers-reduced-motion: reduce` демо стартует с уменьшенной нагрузкой и без притяжения к курсору. Встраивая модули отдельно, задайте режим и расписание кадров самостоятельно.
- **«Реакция на звук»** по умолчанию выключена. Доступ к микрофону запрашивается только после включения на HTTPS или localhost. Web Audio вычисляет уровень сигнала локально, без сохранения и отправки звука. При отключении, скрытии вкладки или уходе со страницы захват прекращается. **«Импульс»** работает и без микрофона.

## Как проверить

`npm test` запускает тесты физики через Node.js. Они не проверяют графику и разрешения браузера. Для ручной проверки:

1. Сведите и разведите линзы. Меняйте вязкость и упругость по отдельности, наблюдая за возвратом после отпускания.
2. Сравните преломление при 0 и 100 в WebGL2. Измените размер B, переключите тему и режим нагрузки. Повторите без WebGL2, проверив, что управление осталось доступным.
3. Отклоните запрос микрофона и проверьте «Импульс». При разрешённом доступе проверьте реакцию на голос, затем отключите переключатель и убедитесь, что браузер прекратил захват.
