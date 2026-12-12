# Gravity Field 0.6 · Приёмка / verification

## 0.5 gate

GitHub PR #4 was already merged before this work. Verified `main` at
`1034a8479f691b7895c06a4687abbae1baea7158`; source tree
`228f139b5b965e6b8764cf43ee88862b6e918253` matched the local test checkout
(excluding private site-hosting metadata). No GitHub Actions workflow runs or
commit statuses were returned for 0.5. This is not a green remote CI claim.

0.5: 104 unit checks and the private lab build passed. Chromium tests
verified native Studio (including teardown), keyboard and pointer flows,
mobile emulation at 390 and 320 px, and reduced motion. Gravity Idle and
theme restoration passed for WebGL2 and fallback modes. The owner reported
that 0.5 worked on their phone; this is not an instrumented hardware
benchmark. Gravity Desktop is experimental, without native Windows 11 acceptance.

## 0.6 browser and performance

- Full Studio browser regression: WebGL2 canvas and chrome, independent
  themes, panel management, timeline, particles, context menu, diagnostics.
  Teardown freed 18 tracked WebGL allocations; this is not a long heap soak.
- Editions panel: keyboard opens it, 1,280 and 320 px layouts fit, preview
  opens Inspector without keys, no licensing HTTP requests, English portal
  shows commercial-use copy. Existing portal and local catalog also exercised.
- Chromium 158, ANGLE/SwiftShader, software WebGL2, `auto`, approximately
  4.2 s per scenario. Two moving lenses, particles and repeated waves.
  RAF = browser callbacks; submitted renders = actual engine WebGL
  submissions, not display presentation.

| Emulated viewport | Quality selected | Browser RAF/s | WebGL renders/s | Frame interval p95 | CPU submission p95 |
| --- | --- | ---: | ---: | ---: | ---: |
| 1280 × 850 | Eco | 57.16 | 29.17 | 16.7 ms | 14.7 ms |
| 390 × 790 | Balanced | 56.67 | 56.43 | 16.8 ms | 19.4 ms |

[Raw sample](studio-perf-06-software.json). 0.5 recorded 28.9 and 54.7
submissions/s respectively on software rendering in the same kind of stress
scenario; these short samples are not a performance improvement claim or
proof of no regressions under all workloads. Hardware and native Windows were
not tested. Target 60–120 FPS is not certified. QuietMix source was not modified.

See [offline licensing security](LICENSING-SECURITY-06.md) for positive and
negative tests, the storage contract and remaining deployment work.

## Separation and export checks

- 115 Node tests passed (104 baseline + 7 licensing + 4 Open Core);
  the existing private lab build passed.
- Free, Pro and clean Free export were built into separate new directories.
  Free browser and SDK ESM run without Pro installed. The staged edition
  has 59 allowlisted files, with no paid implementations or runtime
  import into Pro. Pro has 126 files and shares one canonical engine.
  Both manifests are private. The Free npm tarball was dry-run locally;
  neither package was published.
- The Free byte ledger checks the exact candidate bytes and module
  closure. Negative tests reject changed bytes under an approved name,
  known secret and source-map markers, extra files, hidden Git history,
  symlinks, and stale output directories. This is a reviewed allowlist,
  not a substitute for human review if approvals or inputs change.
- Isolated Chromium: Free WebGL2 at 1280 × 840 and 320 × 680 (keyboard
  controls for basic directional rim lighting, basic morph, ripple,
  theme and Idle), plus reduced-motion static fallback at 390 × 790.
  Pro served Studio, portal, marketplace and SDK from its own staged
  directory with no page errors, missing app assets or external requests.
- Free SDK type surface compiled with strict NodeNext. Full private
  Studio and the 0.5 compatibility entry paths remain intact. No
  native QuietMix or Windows regression run was performed.

The candidate carries the upstream copyright and permission notice.
See [license audit](../LICENSE_AUDIT.md) before considering any public
distribution. Package separation does not revoke previous grants.
