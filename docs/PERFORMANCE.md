# Gravity Field · производительность рабочего стола

[English](#english) · [Как повторить / Reproduction](#reproduction)

## Что измерено

Сравнили код коммита [19621cb](https://github.com/Emoculture/gravity-field/commit/19621cb08a735bb5e0acbad8d28f821a05994c4f) с этой ревизией. Для замера исходный код взят из идентичного локального среза `d25b311`. Локальная страница `desktop/`, Chromium 158.0.8127.0 (headless), Linux x86-64 (AMD EPYC 9V74, облачная машина), Node 24.24.0, Playwright 1.65.1. Обе версии работали на одной машине с WebGL2 через **ANGLE / Vulkan SwiftShader**. Это программный рендеринг, не видеокарта пользователя и не реальный телефон. Вторая конфигурация имитирует мобильное устройство с сенсорным вводом. DPR 1 в обоих случаях.

Режимы Balanced и Auto, тёмная тема. Для каждого сочетания размера и режима новый браузерный контекст, прогрев не менее 1,25 с и трёх отправок, затем один проход около 5 с. Открыты три окна, включён повтор импульсов. Генератор перемещается синтетическими PointerEvent по одной и той же траектории во времени. В начале каждой трети прогона по очереди выбраны Ferrofluid, Elastic Gel и Glass, добавлены три уведомления. Проверены захват и смещение окна, работа WebGL2 и отсутствие отброшенных поверхностей. Число событий ввода зависит от частоты кадров.

## До → после

| Размер | Режим | Отправки | Кадры/с | Интервал p95, мс | Работа p95, мс |
| --- | --- | ---: | ---: | ---: | ---: |
| 1024 × 690 | Balanced | 28 → 60 | 5.57 → 11.88 | 256.7 → 111 | 274 → 104.4 |
| 1024 × 690 | Auto | 51 → 143 | 10.13 → 28.51 | 130.6 → 47.8 | 104.1 → 36.6 |
| 390 × 844 | Balanced | 54 → 99 | 10.78 → 19.6 | 119.7 → 64.5 | 125.3 → 55.4 |
| 390 × 844 | Auto | 87 → 149 | 17.27 → 29.76 | 66 → 45.1 | 63.4 → 25.9 |

- **Кадры/с** — успешные отправки главного рендерера за прошедшее время. Это не число обновлений физического дисплея. **Интервал p95** — 95-й процентиль промежутков между завершениями этих вызовов. **Работа p95** — 95-й процентиль суммы длительностей обработчиков `requestAnimationFrame` приложения на один временной штамп, включая ожидание внутри API, без тестового драйвера. Это не загрузка CPU в процентах и не таймер GPU. Все длительности в мс. Метод: ближайший ранг вверх.
- Вспомогательные отрисовки оптики не засчитываются как отдельные кадры. Число вызовов GL само по себе не измеряет скорость: разделение холста на непересекающиеся области может увеличить число вызовов и одновременно сократить работу шейдера.
- В Balanced число пикселей на кадр не изменилось: 706 560 на рабочем столе и 329 160 в мобильном окне. В Auto адаптивное разрешение снизило объём работы: 410 280 → 190 988 и 210 600 → 89 117–135 000 пикселей соответственно. Поэтому ускорение в Auto нельзя приписать только оптимизации кода. Во всех четырёх прогонах до и после изменений главный рендерер рисовал 13–16 поверхностей.
- Один короткий прогон на общей машине чувствителен к нагрузке. Результаты не гарантируют заданный FPS на Windows, Android или других устройствах.

Дополнительная детализация: длительность вызова главного рендерера и все вызовы рисования WebGL за проход, включая оптику элементов управления. Время вызова рендерера уже входит в работу обработчиков и не должно суммироваться с ней.

| Размер | Режим | Секунды | Рендерер p95, мс | Вызовы GL |
| --- | --- | ---: | ---: | ---: |
| 1024 × 690 | Balanced | 5.02 → 5.05 | 265.2 → 91.4 | 53 → 1884 |
| 1024 × 690 | Auto | 5.03 → 5.02 | 97.2 → 31.4 | 76 → 2203 |
| 390 × 844 | Balanced | 5.01 → 5.05 | 110.1 → 49 | 80 → 1740 |
| 390 × 844 | Auto | 5.04 → 5.01 | 53.5 → 21 | 119 → 1350 |

## Частота планировщика

Отдельный тест в Chromium подавал синтетические метки времени: один шаг на каждое обновление за секунду, крошечная сцена Canvas 2D 64 × 48. Это проверка пропуска шагов, **не тест дисплея или GPU на 144 Гц**.

| Входные метки | Ultra / Balanced / Auto, до → после | Eco, до → после | Static |
| ---: | ---: | ---: | ---: |
| 60 | 60 → 60 | 30 → 30 | 1 |
| 90 | 90 → 90 | 30 → 30 | 1 |
| 120 | 60 → 120 | 30 → 30 | 1 |
| 144 | 72 → 144 | 36 → 30 | 1 |

Движок и независимый `createMotion` в одном окне занимали до двух мест в очереди rAF, теперь одно. Motion в режиме full получил все метки. После уничтожения обоих контроллеров очередь пуста.

## Диагностика

На обоих размерах проверены открытие и закрытие панели, её границы и заполнение показателей. После остановки синтетического сигнала `setAudioLevel(.38)` и затухания волн при открытой панели за следующие 700 мс не появилось кадров или новых вызовов рисования GL. В основной конфигурации таймер WebGL недоступен и отображается N/A. В отдельном запуске ANGLE SwiftShader с расширением таймера получены асинхронные показания. При уничтожении приложения было удалено по два созданных объекта query на контекст страницы. Это не измерение объёма освобождённой видеопамяти. Указанная на панели доля бюджета CPU относится к длительности кадра 16,67 мс, а не к загрузке всего процессора. Она может превышать 100%.

## English

The first table compares successful main renderer submissions per elapsed second, p95 completion intervals and p95 app rAF callback work in milliseconds. One approximately five-second sample per case, after warm-up, on the same headless Chromium and software SwiftShader host. Both viewports use DPR 1. The phone viewport uses touch emulation, not real hardware. The scripted stress case opens three windows, drags the generator, repeats pulses, switches three materials and adds three notifications. Balanced keeps the raster dimensions fixed; Auto may trade resolution for responsiveness. Results are not display FPS, GPU utilization or a cross-device guarantee.

The separate timestamp test uses a 64 × 48 Canvas 2D fixture. All input ticks reached the unrestricted modes, Eco received 30 ticks and Static rendered once. This demonstrates scheduling behavior, not physical refresh rates. The diagnostics overlay did not keep GL or the engine repainting after the scene settled. Timer availability and fallback were tested in separate configurations.

<a id="reproduction"></a>
## Как повторить / Reproduction

Use the same Playwright installation, Chromium executable and host for both. Run from this revision, with Playwright available as a test-only dependency:

```sh
baseline=$(mktemp -d)
git archive 19621cb08a735bb5e0acbad8d28f821a05994c4f | tar -xf - -C "$baseline"
GF_ROOT="$baseline" GF_OUT=/tmp/field-before.json npm run test:perf
GF_OUT=/tmp/field-after.json npm run test:perf
GF_ANGLE=1 GF_ONLY_HUD=1 npm run test:perf
```

`GF_OUT` stores raw samples. `CHROMIUM_PATH` selects Chromium. `GF_RUNS` repeats, `GF_MS` sets the target duration (minimum 3500), `GF_ONLY_CLOCK=1` isolates the synthetic test. `GF_HARDWARE=1` removes the SwiftShader switches but does not guarantee acceleration: inspect the reported driver. No web server or actual microphone is required.
