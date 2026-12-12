# Gravity Field 0.6 · Offline licensing security / Безопасность

**Prototype, not a commerce launch.** `@gravity-field/licensing` provides a verification and storage integration point, not an issuer or checkout. There is no production key, service, network request, secret, price, device fingerprint or background activation check. Existing Gravity Field APIs and private preview remain unaffected. The previous v1 entitlement helper is unchanged; v1 tokens intentionally do not unlock this new v2 verifier.

## Threat model and deployment boundary

- For an unmodified trusted host, verifies that the pinned authority signed a Pro grant and a separate, sufficiently fresh revocation snapshot for the app. A new process with a secure adapter rereads and verifies both tokens before use.
- Individual grants bind to a host-authenticated individual ID. Team grants bind to a host-authenticated team ID **and** the same installation binding as individual grants. The issuer, not the client, checks team membership, seat counts and seat reassignment. Use opaque subject/installation IDs, not emails or hardware identifiers. The expected identifiers, clock, pins and storage must not come from user-editable settings.
- Does not protect JavaScript source, withstand a hostile local administrator/XSS, or enforce a commercial license against modified binaries. An offline verifier cannot discover a new revocation before a newer snapshot is imported or the current snapshot expires. Client feature flags cannot replace server-side authorization or a verified distribution boundary.
- Each revocation snapshot is complete for the audience for all non-expired grants it could affect, with a strictly increasing serial per audience. Revoking a team calls for revoking the IDs of all affected installation grants. An issuer must never reuse IDs or issue two snapshots with the same serial and different values. Rotate trusted keys by distributing new pins through a trusted application update, not by accepting a key from a token. Configure distinct license and revocation key purposes in production.
- Expiration windows below are **technical maximums for this prototype**, not terms or commitments. Signed snapshots can be imported from a separate trusted machine: offline is supported, indefinite offline is not. All licensing remains unconfigured by default.

## Signed format

Three unpadded canonical base64url/ASCII fields: `kid.payload.signature`. Payload is UTF-8 JSON encoded as base64url. Signature is raw P-256 ECDSA SHA-256 `r || s` (64 bytes, IEEE P1363), not ASN.1 DER. Sign these exact UTF-8 bytes:

    gravity-field:v2:<purpose>:<kid>.<payload>

Here `purpose` is exactly `license` or `revocation`. The client does not reserialize JSON. Issuers should emit unambiguous JSON with unique member names. Fields `iat` and `exp` are integer Unix seconds. `exp` is exclusive. No local tolerance is applied for future-issued tokens; set system time correctly.

| Purpose | Claims | Limits |
| --- | --- | --- |
| license | `{v:2,aud,iat,exp,plan:"pro",kind:"individual"\|"team",sub,id,installation,minRevocationSerial}` | ≤4,096 encoded chars, ≤30 days |
| revocation | `{v:2,aud,iat,exp,serial,revoked:[id,...]}` | ≤131,072 encoded chars, ≤1,024 unique IDs, ≤7 days |

IDs are bounded ASCII strings. Audience, subject, installation, key role and revocation floor must match. Grant IDs are opaque and distinct per grant. A newer serial is retained even after clearing activation. Reusing an identical snapshot is permitted; a conflicting or older snapshot is not. Ordinary malformed input does not replace a prior valid activation.

## Integration

```js
import { createGravityLicensing } from '@gravity-field/licensing';
const gate = createGravityLicensing({
  audience: 'gravity.studio',
  individualId: verifiedAccountId,
  teamId: verifiedTeamId, // optional
  installationId: trustedInstallationId,
  keys: [
    { id: 'issuer-1', key: issuerPublicCryptoKey, purposes: ['license'] },
    { id: 'revoke-1', key: revocationPublicCryptoKey, purposes: ['revocation'] }
  ],
  storage: secureHostStore // optional; omit for in-memory activation
});
await gate.restore(); // mandatory first if a store is configured
const result = await gate.activate({license: importedLicense, revocation: importedSnapshot});
if (result.accepted && gate.status().active) enablePro();
```

A host can refresh with `applyRevocation(snapshot)` and recheck `status()`, and sign out with `clear()`. Check `status().active` at each protected operation and on return to foreground, not just once on startup. A result can accept a new revocation snapshot even if that makes access inactive. Do not send signed grants to logs/telemetry.

### Secure persistence

The adapter exposes asynchronous `read(): record|null` and `write(record)` for one versioned record. Keeping the record only in memory is the default: no browser localStorage, IndexedDB, file write or key embedded in JS. Integrate with a trusted host store (e.g. OS-protected keys with authenticated encryption) that correctly isolates accounts, writes atomically, rejects rollback and serializes cross-process writes. A production adapter must protect the snapshot floor and saved clock; encryption alone does not stop rolling back an encrypted file. The library serializes changes within one instance; it is not a cross-process locking service. Keep activation separate from exported design documents.

The verifier detects backwards time within the live process and uses the last timestamp saved on mutation across restarts. It does not turn an offline device clock into a trusted timestamp service. Without host rollback resistance, a restarted app can see stale persisted state. A failed store write suppresses active access in the current instance; the caller must surface the failure. In particular, a failed sign-out write may leave the old encrypted record readable on the next launch; do not report durable sign-out until the adapter has committed successfully.

## Проверка и ограничения

`node --test tests/licensing-06.test.mjs`: **7 тестов с эфемерными ключами**. Покрыты индивидуальная/командная офлайн-активация, привязка установки и аудитории, подмена подписи и открытого ключа, смешение ролей, размеры входов, сроки, отзыв, откат серий, часы, параллельный импорт, восстановление, повреждение хранилища и отказ записи. Тестовые закрытые ключи создаются только в памяти тестового процесса.

Для реального запуска не хватает утверждённых условий, безопасного выпуска и ротации ключей, серверного учёта команд и мест и проверки адаптера хранения на целевых ОС. Браузерный JS сам по себе не даёт защищённого хранилища и защиты от полного отката системы. Без обновления офлайн-клиент узнает об отзыве не раньше окончания текущего снимка. Никаких платежей, серверов и промышленной активации в этой версии нет.

Отдельный smoke в Chromium через настоящий Web Crypto на локальном origin: ключ сгенерирован в памяти страницы; подписанная командная активация принята, отзыв принят, повтор старого снимка отклонён. Запросов к внешним источникам и записей в localStorage/sessionStorage нет. Декларации TypeScript прошли строгую проверку с `--lib es2022,dom`.
