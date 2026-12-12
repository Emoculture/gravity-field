# Gravity Field 0.6 — Open Core & Licensing

Статус / Status: development branch. Готовим приватные артефакты, не публикуем. Commercial terms are drafts, not an offer.

## Boundary / Граница продуктов

| Возможность / Capability | Free | Pro |
| --- | --- | --- |
| Liquid Glass, основные компоненты / core controls | Да | То же ядро / shared core |
| Motion, Idle, Ripple, Haptics | Да | То же ядро / shared core |
| Темы / Themes | Базовые / Basic | Свои материалы / Custom materials |
| Light & Morph | Базовые / Basic | Расширенные / Advanced |
| SDK | Да / Yes | Общий SDK / Shared SDK |
| Studio | Базовая правка и JSON / Basic controls and JSON | Полный редактор, таймлайн, JSON, JS, TS, React / Full Studio, timeline and exports |
| Fusion, Depth, Audio, Particles | Нет / Not in package | Да / Yes |
| Advanced Inspector | Нет / Not in package | Да / Yes |
| Windows integration | WebView2 host | Gravity Desktop — эксперимент / experimental |

Pro uses the same canonical engine as Free, but takes the full implementation. Free must not load Pro to start. Existing wrapper imports and relative URLs remain for QuietMix and the private lab. `packages/licensing` is separate from the renderer. The Studio comparison and voluntary preview are informational; they are not a security boundary.

## Build locally / Локальная сборка

Run from the repository root and choose fresh output directories outside the source tree:

```sh
out="$(mktemp -d)"
node scripts/open-core-build.mjs free "$out/free"
node scripts/open-core-build.mjs pro "$out/pro"
node scripts/open-core-export.mjs "$out/free-export"
```

The Free export is a reviewable staging directory. Не переносите туда `.git`, рабочие файлы, конфигурации, `dist` старой лаборатории или исходники Pro. Do not copy the repository or rely on tree shaking. For a future public repository, start from a new root commit built from the reviewed export only. Publication remains on hold pending provenance review and approval. The existing private demo build (`npm run build`) is **not** a Free export.

## Licensing / Лицензирование

- Free готовится под MIT, в том числе для коммерческих приложений, с сохранением уведомлений. Владельца авторских прав в шаблоне подтверждает пользователь, а не Git-метаданные.
- Pro is prepared as proprietary extensions only where rights permit. Prior MIT permissions and third-party notices survive. See [license audit](../LICENSE_AUDIT.md) and [third-party notices](../THIRD_PARTY_NOTICES.md).
- There is no production license issuer, account server, payment, or published price. The local demo never uses a credential or a key bundled in the code.
- Статус видно в Studio: «Редактор → Версии и лицензия». Для интеграторов: передайте проверяющий экземпляр в `mountLicensePanel` / `setupStudioChrome({licenseVerifier})`. Не используйте приложение в браузере как доверенный источник для серверной авторизации.
- [Licensing security](LICENSING-SECURITY-06.md). The offline verifier authenticates an assertion, not a person's identity. No issuer or trusted persistent adapter is configured in the demo; an already installed offline client cannot learn a new revocation without a new signed snapshot.

Gravity Desktop has not been run on a physical Windows 11 device. Its experimental status and testing instructions in [Desktop 0.5](DESKTOP-05.md) are unchanged.
