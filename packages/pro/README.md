# Gravity Field Pro · приватная тестовая сборка / private test build

Запустите `python3 -m http.server 4182 --bind 127.0.0.1` из этой папки.
Откройте http://127.0.0.1:4182/studio/ для редактора; корень — лаборатория,
`/portal/` — документация, `/marketplace/` — локальный каталог.

Run the same loopback server and open `/studio/`; no account or activation
service is required. The preview does not grant a commercial license.
No package, payment provider, or marketplace is published by this artifact.

`native/desktop/` contains experimental Windows 11 capture source, not a
validated native installer. See `docs/DESKTOP-05.md`; on a configured
cross-compiler host invoke `bash native/desktop/cross-build.sh`.
Use the operating system picker and do not capture protected content.

Shared Liquid Glass attribution remains in `third-party/`.
`THIRD_PARTY_NOTICES.md` tracks recognized copyright and permission notices.
