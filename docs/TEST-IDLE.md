# Gravity Idle · проверка окон и генератора

[English](#english) · [Как повторить / Reproduction](#reproduction)

## Результаты

43/43 модульных теста проекта и 10/10 браузерных сценариев Gravity Idle. Тестировали локальные исходники в Chromium 158.0.8127.0 (Linux, Playwright, программный WebGL2 SwiftShader и принудительный Canvas 2D без WebGL). Мобильные размеры и касания эмулировали. Это не замер производительности на физическом телефоне.

### Генератор

| Размер, CSS px | Прокрутка внутри окна, px | Повтор / импульс |
| --- | ---: | --- |
| 320 × 568 | 34 | работают |
| 390 × 844 | 0 | работают |
| 640 × 360 | 82 | работают |
| 844 × 390 | 64 | работают |
| 1280 × 800 | 0 | работают |

Для каждой кнопки проверены границы и попадание в трёх точках. На коротких экранах сенсорный жест сдвигает содержимое. После доведения прокрутки до конца нижняя панель остаётся на месте, не перекрывает контент и не заходит за док. Нет горизонтальной прокрутки. Проверены включение и выключение повтора и вызов импульса в движке.

### Независимость окон

- Виртуальные часы: до 29 999 мс окно активно, на 30 000 мс начинается возврат к исходному материалу. Уровень рабочего эффекта каждые 500 мс: **0,65 → 0,43353 → 0,20013 → 0,07643 → 0,02116 → 0**. У второго, позже активированного окна значение осталось 0,65.
- Простое наведение не активирует окно. При удержании указателя 40 секунд отсчёт начинается с отпускания. Проверены прерывание плавного возврата и повторная активация. Колесо, прокрутка, ввод, изменение значения, клавиатура и контекстное меню продлевают время только своего окна. В отдельной проверке использовались синтетические события DOM.
- На рабочем столе 1170 × 800 изменение размера генератора с клавиатуры не разбудило уже прокрученный журнал, хотя в нём появилась новая запись. Проверены поля 30 с / 65%, изменение до 5 с / 100%, экспорт параметров в код и скачанный JSON, сброс значений.
- При `prefers-reduced-motion` уровни меняются без анимации. Проверены скрытие, добавление и удаление окон, снятие атрибутов и стилей после `destroy()`.

### Проверка рендера

Два неподвижных окна на одном холсте. Для каждого сравнивали внутренний участок 116 × 80 px до ввода, в рабочем состоянии и через 2,65 с после тайм-аута 5 с. В таблице — сумма абсолютных различий байтов RGBA у активированного окна. Это проверка наличия эффекта, а не оценка качества картинки.

| Материал | WebGL2 | Canvas 2D |
| --- | ---: | ---: |
| Glass | 336 743 | 366 111 |
| Ferrofluid | 281 097 | 293 335 |
| Elastic Gel | 305 351 | 335 927 |

Для всех шести сочетаний изменение соседнего окна равно нулю. После возврата оба участка совпали с исходными побайтно, выбранный материал сохранился. За следующие 800 мс покоя счётчик кадров движка не вырос. Это измерение изолированной сцены, не всей страницы.

## English

43/43 project unit tests and 10/10 Idle browser scenarios passed. The tables above show measured scroll ranges and summed absolute RGBA differences in the activated pane. Both generator actions were hit-tested and exercised at each viewport. The footer stayed put through inner scrolling. Keyboard resizing did not wake a scrolled journal. Exported code and the downloaded JSON reflected the changed timeout and intensity.

With a controlled Playwright clock the default 30 s deadline started a 2.5 s return, independent of the neighbouring window. A held drag deferred expiry until release. Reduced motion skipped interpolation. In the two-pane fixture, all three presets returned to the exact baseline pixels in both software WebGL2 and forced Canvas 2D. The untouched pane did not change. No new engine frames were counted over the next 800 ms. Chromium on Linux, touch emulation and synthetic events are not physical-device or hardware GPU tests.

## Reproduction

Node 24.24.0, Playwright 1.65.1. Playwright is a test-only dependency. From the repository root with Playwright and its Chromium installed:

```sh
npm test
npm run test:idle
```

Optional: `CHROMIUM_PATH` selects another Chromium executable, `GF_SCREENSHOTS` a capture directory. The harness resolves page resources locally. The pixel deltas may vary across browser/driver versions; tests check for a local change, neighbour isolation and eventual restoration rather than a fixed hash.
