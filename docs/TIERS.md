# Free, local preview and Pro · 0.5

**RU.** Это добровольная политика приложения, а не блокировка библиотеки. В режиме Free базовые функции доступны без аккаунта. Локальный предпросмотр показывает возможности Pro, но **не выдаёт лицензию**, не активирует платёж и не заменяет проверку на сервере. Прямые импорты, демо и материалы прежних версий остаются доступными. Правообладатели и условия сторонних лицензий не меняются.

**EN.** Product capability checks are opt-in. The SDK does not read a plan on import, revoke existing 0.4 calls, hide previous demos, change third-party licenses, issue subscriptions or start a checkout. This policy is not a license grant, DRM, backend or payment system.

| Free | Pro product capabilities |
| --- | --- |
| Liquid Glass · `glass` | Fusion · `fusion` |
| Core controls · `components` | Depth · `depth` |
| Motion · `motion` | Advanced Light · `advancedLight` |
| Idle · `idle` | Advanced Morph · `advancedMorph` |
| Ripple · `ripple` | Audio · `audio` |
| Base SDK · `sdk` | Desktop · `desktop` |
| Base themes · `themes` | Particles · `particles` |
| Limited Studio · `studio` | Full Studio · `fullStudio` |
| | Custom materials · `customMaterials` |
| | Advanced Inspector · `advancedInspector` |

## Two different decisions

```js
import { createGravityEntitlements, GRAVITY_FEATURES } from 'gravity-field/gravity-entitlements';

const access = createGravityEntitlements();
access.can('glass');             // true
access.can('particles');         // false
access.setPreview(true);         // explicit, local and reversible
access.tier;                     // 'preview', never 'pro' from this switch
access.allowsPreview('particles'); // true: educational, local rendering
access.can('particles');         // still false: no production entitlement
access.clear();                  // invalidate previews, claims and pending verifications
```

Use `Object.entries(GRAVITY_FEATURES)` for product tables. Unknown identifiers always fail closed. Only use `allowsPreview` for demo content that is safe to show anyone, never for a protected export, subscription, API call or privileged data. An application can keep its existing 0.4 workflow ungated while applying this policy to distinct new product surfaces. Neither local storage nor URL parameters establish Pro status.

## Optional signed host claims

A production host **must** independently authorize each protected operation on its server. The browser check below is a UI convenience. Anyone controlling their browser can modify local code or its clock. This repository does not ship a signing key, issuer, subscription service, production identity, user database or revocation endpoint.

```js
const access = createGravityEntitlements({
  publicKey: pinnedPublicCryptoKey, // ECDSA P-256, verify usage
  audience: 'my-editor',
  subject: signedInAccountId
});
const verified = await access.verify(tokenFromTrustedHost);
if (verified && access.can('fullStudio')) showProTools();
else showFreeTools();
// On account changes: access.clear(); create a fresh controller for the new user.
```

Wire format, intentionally **not JWT**:

1. An issuer encodes UTF-8 JSON with `v:1`, `plan:"pro"`, `aud` and `sub` bound to the exact host and user, plus integer Unix seconds `iat` and `exp`. Use short lifetimes. Let `payload` be the unpadded base64url of these bytes.
2. The issuer signs the UTF-8 bytes of `gravity-field:v1.` followed by that exact encoded payload using ECDSA P-256 / SHA-256. Encode the **64-byte raw r || s** signature, not DER, as unpadded base64url. Pass `payload.signature` to `verify` (maximum 4096 characters). The verification key comes from the host, never from that payload.
3. Missing crypto or pinned configuration, bad encoding/signature, different audience/user, wrong plan, future issue time, expired or malformed times return false. A verification attempt immediately clears the previous claim. A stale asynchronous result cannot overwrite a more recent decision. `can` and `tier` recheck time on access; no idle polling. Clear on sign-out. Local preview remains distinct from production even if verification fails.

Run `node --test lib/gravity-entitlements.test.js`. Tests use ephemeral signing keys, not a real account or purchase.
