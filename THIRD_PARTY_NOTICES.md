# Third-party notices / Сторонние лицензии — Gravity Field 0.6

This inventory does not grant any rights beyond the cited licenses. Keep the
complete notices, not just this summary. See [the provenance audit](LICENSE_AUDIT.md)
for exact inputs, historical packages and unresolved points.

| Dependency | Use and declared license | What travels with an output |
|---|---|---|
| Bilal Abdullah Gürşen's Liquid Glass, [03e26e0](https://github.com/bilalgursen/liquid-glass/tree/03e26e0836357ade7931f55cb4a11cfe9c92076c), MIT | The unmodified GLSL strings in `lib/liquid-glass.js`; also used by legacy and MaterialEngine renderers. The new renderer transforms the original string and emits derivative shader code. | [Full upstream MIT notice](third-party/BilalGursen-LiquidGlass-LICENSE.txt) in both editions whenever distributed, including bundles/minified code, with notices preserved. |
| Hallmark Custom, [Nutlope/hallmark 04977e1](https://github.com/Nutlope/hallmark/tree/04977e15f3dfd6ee4b74c887dac3eb52665d6c92), MIT | Design process and audit tooling. Source design-brief comments appear in CSS; no runtime installation in Gravity Field. | [Locally verified Hallmark skill notice](licenses/HALLMARK-DESIGN-TOOL-MIT.txt). Preserve if redistributing the tool or substantial template code. No upstream images or demo template bundles identified in the checked source tree. |
| [React](https://github.com/react/react/blob/main/LICENSE), [React DOM](https://github.com/react/react), [scheduler](https://github.com/react/react/tree/main/packages/scheduler), MIT | React is an optional peer of the SDK adapter. React DOM and scheduler may be supplied by a consuming app and were used in a separate test environment. | No React runtime embedded in the Free/Pro browser SDK output if the adapter is left as ESM with an external peer. If bundled by a host, preserve notices matching that host's resolved packages. |
| [Electron](https://github.com/electron/electron), [Tauri](https://github.com/tauri-apps/tauri), [WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) | Example host code/configuration, not redistributed host binaries. | Host implementer must inspect the exact installer, Chromium/Node and platform libraries, resolved Cargo/npm/NuGet dependencies, runtime terms and notice files. Do not equate example code with runtime redistribution permission. |
| [MinGW-w64](https://github.com/mingw-w64/mingw-w64/blob/master/COPYING), [winpthreads](https://github.com/mingw-w64/mingw-w64/blob/master/mingw-w64-libraries/winpthreads/COPYING), [GCC runtime/libstdc++](https://gcc.gnu.org/onlinedocs/libstdc%2B%2B/manual/license.html) | The historical cross-built Windows test EXE used static MinGW/GCC startup/runtime code and system DLL imports, not bundled Windows DLLs. MinGW is mixed-license; GCC GPL-3.0 and Runtime Library Exception 3.1 apply to relevant source/runtime as marked. | Review each matching toolchain package, preserve its full notices/conditions, retain build inputs/source references as applicable, and validate actual binary before handoff. The earlier test ZIP carried matching Debian notices, GPL text and exception. No native binary belongs in the Free web export. |
| Earlier QuietMix CSS/SVG Liquid Glass, MIT notice with attribution “liquid-glass contributors” | QuietMix history; no independent matching upstream revision identified. No matching feature code positively identified in Gravity Field. | Historical scope must be determined at source level. Preserve the exact old notice with that asset where applicable. Do not treat it as a license to all QuietMix UI or audio code. |
| Microsoft WebView2 SDK distribution terms and notice file from QuietMix | QuietMix 1.0.x embeds SDK components (1.0.4370.26 documented). Gravity Field does not ship those binary payloads; its C# host is an example. | Review any package that actually ships the SDK/loader against the exact upstream terms and include the corresponding notice files and license. QuietMix source files have their own notice directory. |

System fonts are only referenced; font binaries are not supplied. Existing web
graphics are SVG markup and generated visuals; copying design identity assets
to a public package still requires rights clearance. No third-party logo or
font permissions are conveyed by an MIT notice for the code.

Node.js, Python, TypeScript, Playwright, Chromium and esbuild are development or
test tooling where used, not browser SDK distribution contents. The upstream
Liquid Glass demo's React, UI SDK, Radix, Tailwind, icon and router dependency tree
is not imported by the extracted shader strings.
