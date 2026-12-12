# Gravity Field 0.6 — аудит происхождения и лицензий

**Статус:** технический аудит для принятия решения. Ниже зафиксированы проверенные
исходники и артефакты, а не юридическое заключение о правообладании.
**Публичный выпуск не разрешён:** нужно подтвердить цепочку прав и закрыть
неизвестные позиции до утверждения манифеста Free и коммерческих условий Pro.

## 1. Проверенные границы

- Gravity Field: проверены базовые деревья 0.1–0.5, доступная локальная история и
  соответствующая ветка 0.5; после её merge за основу 0.6 взят `main`
  [1034a84](https://github.com/Emoculture/gravity-field/commit/1034a8479f691b7895c06a4687abbae1baea7158).
  Проверены манифесты, история файлов с лицензиями, CSS/HTML/SVG, импорты и
  текущие границы 0.6. Старые коммиты и теги не изменялись.
- QuietMix: просмотрены 12 уникальных достижимых коммитов двух публичных
  веток и шести тегов, содержимое всех шести ZIP, сведения GitHub Releases
  и указанный отдельно локальный исходный снимок preview. SHA-256 каждого
  опубликованного ZIP сверен со значением GitHub. Бинарники не запускались.
  Не менялись исходники, теги и опубликованные материалы.
- Liquid Glass: скачаны лицензия и исходный `engine.ts` из конкретного
  upstream-коммита, а не из меняющейся ветки. Выполнены побайтовые сравнения.
- Конфигурации недоступных хостов, история поставок вне GitHub, договоры,
  уступки прав, код на удалённых личных компьютерах и чужие сборки не
  считались проверенными. Git-автор, GitHub-логин и загрузка релиза сами по
  себе не подтверждают владение интеллектуальными правами.

## 2. Доказанное происхождение

| Часть | Проверенное происхождение | Правовой/выпускной статус |
| --- | --- | --- |
| Исходные GLSL `VERTEX` и `FRAGMENT` | [bilalgursen/liquid-glass 03e26e0, engine.ts](https://github.com/bilalgursen/liquid-glass/blob/03e26e0836357ade7931f55cb4a11cfe9c92076c/src/components/liquid-glass/engine.ts) → QuietMix [a58de83](https://github.com/Emoculture/QuietMix/commit/a58de83), [b7b983d](https://github.com/Emoculture/QuietMix/commit/b7b983de2f8e17abf4f2a705273a21024f0e174e) `ui/vendor/engine.ts` → Gravity Field `lib/liquid-glass.js` (в начальном коммите `73847aa` локальной цепочки 0.2+). | Полный `engine.ts` upstream = QuietMix побайтно. Обе GLSL-строки из Gravity Field = upstream побайтно. [MIT Bilal Gürşen](https://github.com/bilalgursen/liquid-glass/blob/03e26e0836357ade7931f55cb4a11cfe9c92076c/LICENSE); право коммерческого использования и распространения сохраняется при соблюдении MIT. Не зачислять эти строки в исключительный Pro. |
| Рендереры `lib/renderer.js`, `lib/material-renderer.js`, `lib/material-renderer-shader.js` | Legacy и MaterialEngine ссылаются на upstream. Специализатор читает `FRAGMENT` и заменяет части шейдера при создании программ. В 0.4 появились оптические слои и несколько источников света, 0.5 добавила параметры поверхности/частицы. | Встроенная производная GLSL-сборка сохраняет MIT-уведомление upstream. Разграничение делается по конкретному выражению кода, не по имени файла или маркетинговой функции. Подтверждение прав на собственные добавления отдельно. |
| Базовая физика/компоненты | `lib/physics.js`, `material-physics.js`, `motion*.js`, `materials.js`, `components.js`, `interactive-*.js`, `gravity-idle.js`, стили/токены; развитие прослеживается по деревьям проекта. 0.5 добавила `gravity-haptics`, `gravity-themes`, `sdk/`. | Кандидаты в MIT Free. Приказ о подготовке MIT не делает предыдущие пакеты MIT задним числом. Отдельно подтвердить права на собственную часть и перечислить файлы/границы реализации. |
| Расширения | `gravity-fusion.js`, `optical-physics.js` (смешанный файл: базовый Ripple и расширенные Depth/Light), `gravity-morph.js`, `gravity-audio.js`, `studio/` — в 0.4 (`53ce2c1` локально, [PR №3](https://github.com/Emoculture/gravity-field/pull/3)); `gravity-particles.js`, `material-particle-pass.js`, `gravity-inspector.js` — в 0.5 ([PR №4](https://github.com/Emoculture/gravity-field/pull/4)). | Кандидаты в коммерческий слой только в собственных выделенных частях. Базовые Motion/Morph/Light и открытый upstream затрагивать нельзя. Текущий код не признан исключительной собственностью одним фактом присутствия в приватном репозитории. |
| Native Gravity Desktop | `native/desktop/main.cpp`, `capture-mingw.hpp`, `optical.hlsl`, `optical-policy.hpp`, скрипты. D3D11/DirectComposition/WGC, отдельный HLSL, не исходный Bilal GLSL. Windows API и MinGW ABI — интерфейсы платформы; самостоятельность авторского кода не доказывается API-именами. | Экспериментально; исходники и тестовый EXE отдельно от Web Free. Условия MinGW/GCC приведены ниже. Не заявлять, что текущий бинарник принят на физической Windows. |
| Бренд и визуалы | Единственный проверенный standalone web-графический файл в 0.5 — `mark.svg` (орбитальные эллипсы, добавлен в `73847aa`); встроенные SVG-примитивы/иконки в HTML Studio, lab, портала и каталога; процесс Hallmark Custom обозначен в CSS. `system-ui`/системные семейства, файлов шрифтов в базовом tracked-дереве нет. | Нет импорта пакета иконок или поставки шрифта в проверенной версии. Зафиксировать происхождение рисунков/знака до публикации собственных ассетов; доказательства договорного разрешения на товарный знак/чужие ассеты отсутствуют. Не импортировать изображения из QuietMix (PNG/ICO/скриншоты) в Free. |

Контрольные SHA-256 (текст GLSL между обратными кавычками с LF; лицензия и
upstream engine как скачанные байты):

```text
upstream engine.ts    325eff8eb04e90e372ae71ef9451d825f51aca5d9d178d3ab103c68f7d8aee2a
upstream MIT LICENSE  d2efc5797d974d50e4a7e6270bd6564be163ce3406d58398c5ddbc886e08d669
VERTEX              655c244ab7ccf501775f354df686e623d04b0ac274b3386472de7c127afe5227
FRAGMENT            5d02bccf73a4b973f82626c8835f7efd9cf49748459242644f91af1c92d789f9
```

[Текст MIT у Open Source Initiative](https://opensource.org/license/mit)
требует сохранять уведомление при распространении копий и существенных частей.
[Документация GitHub о лицензировании](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)
отдельно разбирает, почему доступность репозитория не равна универсальному
лицензионному разрешению. Это не отменяет права, полученные по иным основаниям.

## 3. История распространения

### Gravity Field

В проверенной истории Gravity Field 0.5 нет общей корневой лицензии MIT;
в package.json 0.5 `private: true`, `license: UNLICENSED`. README отдельно
отсылает к лицензии upstream. Тестовые/приватные сборки существовали, но
публичная выдача всего Gravity Field по MIT не установлена. Нельзя на этом
основании объявлять, что весь исходный код принадлежит одному лицу, или
исключать ранее выданные в частном порядке разрешения.

### QuietMix

[Публичные релизы](https://github.com/Emoculture/QuietMix/releases) и их Git
теги проверены. В доступной публичной истории корневой MIT для всего проекта
не обнаружена: `third-party/` содержит отдельные уведомления. С 1.0.0
(`64a58cf`) присутствует MIT с атрибуцией “liquid-glass contributors” для
старого CSS/SVG-слоя; файл уведомления и CSS обнаружены, но точный внешний
репозиторий и ревизия не установлены. Это **отдельное происхождение**,
не Bilal GLSL. Потом отдельно появился MIT Bilal для WebGL2 (`a58de83`).

| Артефакты | Наблюдение |
| --- | --- |
| `v1.0.0`, `v1.0.1`, `v1.0.1-fix`, `v1.0.2-preview.1` | ZIP включает отдельные старый LiquidGlass MIT, WebView2 LICENSE и WebView2 NOTICE. Старый полный MIT также обнаружен в байтах EXE. |
| `v1.0.2` | ZIP содержит обе MIT и оба уведомления Microsoft отдельными файлами; обе полные MIT также обнаружены внутри EXE. |
| [`v1.0.3-preview.1`](https://github.com/Emoculture/QuietMix/releases/tag/v1.0.3-preview.1) | Только EXE и `ПРОЧТИ.txt`. Полные оба MIT-текста найдены внутри EXE. Отдельных WebView2 LICENSE/NOTICE нет, полные тексты из исходного дерева не найдены обычным байтовым поиском (UTF-8 CRLF/LF и UTF-16LE); совпадение одной строки © Microsoft не подтверждает наличие полного уведомления. Нужна отдельная проверка распакованных ресурсов и состава распространяемых SDK-бинарников. Это наблюдение о комплектации, не вывод о нарушении. |

Сам preview 1.0.3 описан в релизе как бинарный; Git-тег указывает на `b7b983d`
стабильной базы. Локальный исходный снимок `4190642` содержит `ui/vendor/gravity-field/UPSTREAM`:
заявлен Gravity Field 0.3 [b7b8bbb](https://github.com/Emoculture/gravity-field/commit/b7b8bbb40385a71f42f76eac643ce5094fbf35eb)
и только runtime JS/два stylesheet. Побайтовый поиск подтвердил, что полный
`src/quietmix.html` из локального снимка (380 071 байт, SHA-256
`4bcc91c381316fe910d8264c8951665a6ecbd3b0b50420dcddb0f84c27c63559`)
присутствует в публичном preview EXE и отсутствует в EXE стабильной 1.0.2.
Это обратное направление Gravity Field → QuietMix.
Такие части уже распределены в виде бинарной поставки preview; не утверждать,
что они никогда не распространялись, что бинарная доступность сама по себе
выдала MIT на собственные добавления, или что можно отозвать разрешение
на старые копии. Журнал сборки/совпадение содержимого не заменяют договор.
Из QuietMix → Gravity Field положительно подтверждён перенос upstream GLSL
через QuietMix; доказательств переноса всего QuietMix UI, C# или аудиодвижка
в проверенный Gravity Field нет. Полный поиск сходства не доказывает
происхождение неизвестных/переписанных фрагментов.

### Нативные зависимости QuietMix в проверенных выпусках

Побайтовый поиск подтвердил, что во **всех шести EXE** встроены полные
оригинальные файлы `Core.dll`, `WinForms.dll` и `WebView2Loader.dll` из
[Microsoft.Web.WebView2 1.0.4370.26](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4370.26)
(NuGet: пути `lib/net462/Microsoft.Web.WebView2.{Core,WinForms}.dll` и
`runtimes/win-x64/native/WebView2Loader.dll`). Сравнение исходных
`Microsoft-WebView2-{LICENSE,NOTICE}.txt` с файлами NuGet показало полное
совпадение. Условие SDK для бинарной поставки предписывает воспроизвести
уведомление, условия и отказ от гарантий в документации или сопроводительных
материалах. В 1.0.3 preview это не подтвердилось; рекомендовано проверить
всю сопровождающую документацию и отдельно согласовать исправление
комплектации, не меняя историю и не считая аудит юридическим выводом.

## 4. Зависимости и границы артефактов

- Рабочая базовая выдача не устанавливает обязательные npm runtime-зависимости.
  React — [опциональный MIT peer](https://github.com/react/react/blob/main/LICENSE)
  для React-адаптера. `react-dom` и `scheduler` могут входить в приложение
  потребителя или отдельную проверку React; они не нужны vanilla-импорту и
  не должны поставляться как часть собственной vanilla-сборки.
- В upstream Liquid Glass есть React, Tailwind, TanStack, Radix, Hugeicons и
  прочие прямые/транзитивные пакеты. Импорты из `engine.ts` не переезжают
  вместе с текстом шейдеров. Не добавлять все лицензии upstream сайта
  в список фактически поставляемого кода и не захватывать тот сайт в экспорт.
- Electron/Tauri/WebView2 в Gravity Field — примеры. У Electron Chromium и
  Node и их цепочки лицензий; у Tauri зависящие от target crate и webview;
  у WebView2 — SDK, отдельное runtime-распространение. Никакой общий SBOM
  для ещё не собранных Electron/Tauri/WebView2 установщиков не заявлен.
  Создавать SBOM из зафиксированного lockfile каждого фактического хоста.
  [WebView2: инструкции Microsoft](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution).
- В историческом Windows ZIP Gravity Desktop 0.5 проверены фактические
  имена файлов: EXE, README, SHA256, MinGW/GCC notices, GPL-3.0, Runtime
  Library Exception 3.1 и `SOURCES.txt`. Указаны Debian 13, MinGW-w64
  12.0.0-5, GCC 14.2.0-19+27+b1 POSIX и Binutils 2.44-3+12+b1.
  Нативный скрипт использует `-static`; системные DLL не раздавались.
  Полный динамический import list не перечисляет статические фрагменты.
  Для финального бинарника нужна сверка link map, реально вшитых runtime
  и соответствующих разрешений на распространение, включая MinGW/winpthreads,
  [GCC Exception](https://gcc.gnu.org/onlinedocs/libstdc%2B%2B/manual/license.html)
  и условия каждого стороннего компонента. Этот EXE не переносится в Free.
- В проверенном локальном снимке QuietMix preview `package-lock.json`
  закрепляет esbuild 0.28.2 и платформенные опциональные `@esbuild/*`
  (dev-only, MIT по lockfile); сборщик не включается в Gravity Field.
- Локальная Node/Python/Playwright/Chromium/TypeScript/esbuild среда не
  отгружается вместе с SDK. Не считать локальный dev/test lockfile списком
  зависимостей потребительского дистрибутива.
- Hallmark Custom применялся как инструмент дизайна. Текст лицензии сохранён
  из `skills/hallmark/LICENSE` на ревизии `04977e1`. Кэш инструмента,
  скрипты, демонстрационные изображения и каталоги не входят в web SDK.

## 5. Выпускные условия

1. Установить правообладателя и письменные основания или разрешения для
   собственных файлов, вкладов, графики и спорной наследованной части; не
   подменять согласие информацией об авторах Git. Не включать непроверенные
   сторонние ассеты. Заполнить атрибуцию MIT предложенной Free-выдачи.
2. Утвердить точные перечни Free и proprietary Pro. В смешанных файлах
   разграничить реализации/выдачи; одинаково сохранить MIT upstream в Free
   и Pro, включая сгенерированный GLSL. Оставить заглушки/публичные интерфейсы
   без коммерческих реализаций. Старая открытая лицензия важнее новой
   классификации продукта.
3. Для любой публичной выдачи использовать чистый новый каталог/архив из
   проверенного списка. Не публиковать монорепозиторий/его Git-историю,
   настройки, тестовые ключи, source maps, внутренние документы и Pro-зависимости
   в Free. Наличие проверок утечек снижает риск, но не подтверждает цепочку прав.
4. Раздельно проверить сторонние notices в точных опубликованных
   байтах web/npm/native, при необходимости откорректировать будущую
   отдельную поставку QuietMix после согласования. Ничего в истории и старых
   релизах QuietMix не исправлялось в 0.6.
5. [Коммерческие документы](licenses/README.md) пока DRAFT. Правообладатель,
   условия, цены, юрисдикция, приоритет языка, потребительские правила,
   приватность и схема распространения Pro подлежат отдельному рассмотрению.
   Никакого выпуска пакетов/релизов или подключения оплаты на этой стадии.

## English summary

The pinned upstream shader and its MIT notice are verified byte-for-byte; the
MIT applies to that material in either edition. No repository-wide MIT grant
was found in the accessible pre-0.6 Gravity Field or QuietMix histories.
Verified QuietMix distribution does not by itself establish either exclusive
ownership or relicensing rights in all shipped material. The old CSS/SVG
upstream and commercial chain of title need confirmation. The Windows preview
ZIP missing standalone WebView2 notices needs separate investigation; existing
QuietMix sources or releases are unchanged. Keep both new Free disclosure
and Pro agreements staged for review; do not make a public export until
attribution, per-file scope and third-party obligations are cleared.
