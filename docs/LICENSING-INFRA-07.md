# Gravity Field 0.7 — Licensing Infrastructure

**Локальный испытательный стенд. Не запускайте его за публичным прокси.** Сервер
слушает только `127.0.0.1`, отсекает чужой Host/Origin и не подключается к
провайдерам оплаты. Нет DNS, магазина, внешних аккаунтов, вебхуков и публикации
пакетов. QuietMix и публичные импорты Gravity Field 0.6 не менялись.

## Запуск

Нужны Node.js 22+ и npm для подготовки пакетов. Папка данных должна быть вне
репозиториев и недоступна другим пользователям системы. Пример для Bash:

```bash
umask 077
state="$(mktemp -d)"
read -rsp 'Пароль локального администратора: ' pw; printf '\n'
printf '%s\n' "$pw" | npm run license:local -- bootstrap "$state" gravity-admin
unset pw
npm run license:local -- provision "$state"
npm run license:local -- serve "$state"
```

1. Откройте `http://127.0.0.1:4187/account/` **на машине, где запущен сервер**.
2. Войдите как администратор. В разделе «Безопасность» включите TOTP и сохраните
   резервные коды. Затем доступен отдельный раздел `/admin/`.
3. Зарегистрируйте отдельный тестовый аккаунт (без реального email или телефона).
   В Admin выдайте ему индивидуальную лицензию или выдайте лицензию его команде.
4. В Account получите активацию для непрозрачного идентификатора установки.
   Для отключения выберите действующую установку. Скачивания проверяют права,
   SHA-256 и подпись Ed25519; тестовый заказ сам по себе прав не даёт.

Роли: пользователь; `support` (чтение), `licensor` (выдача и отзыв),
`admin` (включая продукты, роли, ротацию, тестовые заказы). В командах
есть владелец, менеджер и участник. Удаление участника и отключение аккаунта
аннулируют соответствующие активации и ожидающие запросы в той же транзакции.
Административные API требуют активной 2FA; bootstrap доступен только офлайн через CLI.

## Interface

- `/api/auth/*`: pseudonymous registration, cookie sessions, TOTP enrollment and recovery codes.
- `/api/team/*`: memberships and team roles. `/api/admin/*`: authorization and operational views.
- `/api/license/challenge`, `activate`, `deactivate`, `revocation`, `pins`: v2 claim format
  compatible with the 0.6 [offline verifier](LICENSING-SECURITY-06.md). The host must configure the
  expected identity, installation and trusted pins; a token cannot supply its own trusted key.
- `/api/registry/token` then `/api/registry/download`: authenticated POST with a short-lived,
  single-use token bound to the person and artifact. Download rechecks current entitlement.
- `/api/commerce/*`: Free, Pro Individual and Pro Team sandbox plans; a test trial,
  orders, subscriptions and cancellation. The test adapter makes no remote calls.
  Admin issues actual test licenses independently from recorded trial/order status.

All POST requests use same-origin JSON and the `X-Gravity-Request: 1` header.
The provision command builds both packages in a fresh directory, checks
the entire npm tarball against the staged files, and registers them privately.
The Free build excludes the server, admin, keys and Pro code; MIT permissions
remain intact. **No npm publish is involved.**

## Backup and recovery

Stop the local server. Backup and restore commands read a separate 16+ character
passphrase from stdin. Store the encrypted archive and passphrase separately
outside Git, and protect the vault with OS permissions.

```bash
read -rsp 'Пароль резерва: ' pw; printf '\n'
printf '%s\n' "$pw" | npm run license:local -- backup "$state" /private/folder/gravity.backup
# restore path must not exist:
printf '%s\n' "$pw" | npm run license:local -- restore /private/folder/gravity-restored /private/folder/gravity.backup
unset pw
```

Restore clears browser sessions, pending TOTP enrollment and one-time tokens;
the copied state cannot start serving. Retire the old local instance, then run
`npm run license:local -- recover-local /private/folder/gravity-restored retire-old-local-instance`.
Recovery rotates issuer and revocation keys, disables prior pins and invalidates
restored licenses. Reissue to eligible accounts after comparing with an authoritative
record and configure consumers with the new trusted pins. Until they refresh
or expire, offline copies using old pins cannot see later revocations.

[Security report and acceptance](SECURITY-07.md). Legal acceptance and
Gravity Desktop on a physical Windows 11 machine: **NOT VERIFIED**.
