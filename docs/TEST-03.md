# Gravity Field 0.3 · Interactive Desktop

[English](#english) · [Как повторить / Reproduction](#reproduction)

## Что проверили

Тесты открывают локальную копию `desktop/` и минимальный пример из `examples/interactive/`. Это проверка браузерной библиотеки, а не установщика Windows.

* **Модули.** В пустой документ без рендерера подключили девять контроллеров: окна, док, переключатель, карточки, подсказку, два меню, уведомления и полосу прокрутки. Проверили состояние после вызова API и удаление добавленной разметки и атрибутов при `destroy()`. Запросов контекста WebGL не было.
* **Окна.** Перетаскивание и изменение размера мышью, прилипание к краю, отмена при потере фокуса, перемещение и изменение размера с клавиатуры, разворот и возврат, сворачивание, закрытие и повторный вызов из дока.
* **Ввод.** Переключатель, выбор волны, амплитуда, перетаскивание карточки и сдвиг стрелкой. Навигация в доке с клавиатуры, увеличение при наведении, подсказка, уведомление, клавиши Home/End и перетаскивание ползунка прокрутки. Меню открывали клавишей Enter, контекстное меню через Shift+F10 и правую кнопку мыши. Проверяли Escape и возврат фокуса к кнопке меню.
* **Оптика и настройки.** В Chromium проверили компиляцию шейдеров, линковку, реальные вызовы отрисовки WebGL2 и ненулевую альфу общей поверхности. При 1280 × 800 зарегистрировано 12 видимых поверхностей. Переключили тему, изменили семь параметров с клавиатуры и выбрали Eco. Сравнили содержимое буфера обмена с кодом и прочитали выгруженный JSON, включая три окна и значение преломления. Подготовленный фрагмент кода в стороннее приложение не встраивали.
* **Сенсорный ввод.** Эмуляция Chromium при 390 × 844 и 320 × 844: касание переключателя, меню, перемещение окна за заголовок, открытие настроек и журнала, уведомление. Проверяли границы пяти кнопок дока и отсутствие горизонтальной прокрутки страницы.
* **Без WebGL и при ограничении движения.** В отдельных сценариях `getContext` для WebGL возвращал `null`: проверяли Canvas 2D и отсутствие вызовов рисования WebGL. При `prefers-reduced-motion: reduce` проверяли Static, переключение формы волны, ползунок, меню и разворот окна. В отдельном примере после синтетического `pagehide` не осталось созданных поверхностей, новых вызовов рисования в следующие 280 мс не было. Это не замер освобождённых байт видеопамяти.

## English

The suite drives the local desktop and the minimal example. It checks all nine standalone controllers without a renderer, window snapping and cancellation on blur, drag and resize, keyboard movement, maximize/restore, minimize, close and reopen. It also checks card movement, switch and waveform controls, dock magnification and keyboard focus, tooltip dismissal, notifications, menu focus and Escape, right-click and Shift+F10, keyboard and pointer scrolling.

The WebGL2 run checks shader compilation, linking, draw calls and nonempty output on a shared layer with 12 visible surfaces at 1280 × 800. The test switches themes, adjusts seven parameters, selects Eco, compares copied code to the snippet and parses the JSON download. The snippet was not installed in a separate application. The minimal example removes its surfaces on synthetic `pagehide` and makes no further WebGL calls to draw for 280 ms. This is not a GPU memory measurement.

Chromium touch emulation covers 390 × 844 with WebGL2 and 320 × 844 without WebGL, including title-bar drag, switches, menu and dock actions. A separate null-context run verifies Canvas 2D fallback. The reduced-motion run checks Static mode and keyboard interaction. No physical phone, Windows WebView2, dedicated GPU, Safari or Firefox was measured here.

<a id="reproduction"></a>
## Как повторить / Reproduction

Node 24.24.0 · Playwright 1.65.1 · headless Chromium 158.0.8127.0 · Linux x86-64. Playwright is a test-only tool, not a runtime dependency.

```sh
npm test
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:desktop
```

`CHROMIUM_PATH` selects an existing executable. `GF_TEST=cadence` filters to the measurement only. `GF_SCREENSHOTS` names an optional output directory. The browser test serves repository files via local route fulfillment; no separate server or real microphone is needed.

## Замеры / Measurements

`npm test`: 39/39. `npm run test:desktop`: 12/12. Chromium ANGLE / Vulkan **SwiftShader** (software rendering), 1024 × 690 CSS px, DPR 1, 12 surfaces. Same viewport and content across all three samples. `setAudioLevel(0.38)` supplies a constant synthetic input. Warm-up: 600 ms per mode; target sample: 2100 ms. Elapsed wall time and frame-count differences are recorded separately.

| Quality | Path | Seconds | Engine frames | WebGL draws | Engine frames/s |
| --- | --- | ---: | ---: | ---: | ---: |
| Balanced | WebGL2 | 2.265 | 16 | 16 | 7.07 |
| Eco | WebGL2 | 2.340 | 30 | 30 | 12.82 |
| Static | Static | 2.101 | 0 | 0 | 0 |

После снятия сигнала и затухания в Balanced за 650 мс: **0 новых кадров и 0 вызовов рисования WebGL**. Считаем кадры движка в секунду, не обновления дисплея. Программный рендеринг затратен, замер короткий и зависит от нагрузки хоста. Это не прогноз скорости на телефоне или ПК.

After settling in Balanced without input, the 650 ms idle sample recorded **zero new frames and zero WebGL draws**. These are engine submissions, not displayed frames. Short samples vary with host load and do not establish device performance. The separate demonstration uses a fixed browser clock for recording, not for these measurements.
