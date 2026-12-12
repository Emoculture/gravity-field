# Gravity Field 0.5 · third-party inventory

**Границы проверки.** Это инвентаризация исходников и локальной npm-упаковки, не передача прав на весь проект. MIT у исходных шейдеров не означает MIT для Gravity Field. Free / Pro описывают доступность функций, а не заменяют лицензию. Перед распространением собственной сборки проверьте её фактическое содержимое и разрешение правообладателя.

## JavaScript and shaders

| Component | Origin and location | Distribution notes |
| --- | --- | --- |
| Liquid Glass shader source | Bilal Abdullah Gürşen, 2026. [Upstream MIT license at commit 03e26e0](https://github.com/bilalgursen/liquid-glass/blob/03e26e0836357ade7931f55cb4a11cfe9c92076c/LICENSE); embedded via QuietMix revision `b7b983de2f8e17abf4f2a705273a21024f0e174e`, `ui/vendor/engine.ts`. Gravity's [liquid-glass.js](../lib/liquid-glass.js) records both revisions. | Preserve the complete [MIT notice](../third-party/BilalGursen-LiquidGlass-LICENSE.txt) with redistributed shader code, including bundled or minified builds. It is included inline and as a separate file. |
| Gravity Field | ESM code, adapters, examples, separate [shader specialization](../lib/material-renderer-shader.js). | The project manifest declares `private: true`, `license: UNLICENSED`. This report grants no additional license. The shader notice still applies to the upstream portions. |
| React | Optional peer, imported only by [the React SDK adapter](../sdk/react.js) and relevant examples/test entries. [React MIT license](https://github.com/react/react/blob/main/LICENSE). | React and React DOM are not embedded in this npm artifact. If compiling a React application, include the notices from the exact host packages bundled there. |

No mandatory external npm runtime dependency is declared for the SDK. No standalone third-party font, icon set or React runtime is required by the staged vanilla example. The example uses system fonts and real form controls. The local browser harness, TypeScript, esbuild, Playwright and Chromium are development tools; their binaries and the optional test bundle are not part of the npm SDK. A release of a browser shell or other application needs its own inventory.

## Host boundary

- [Electron](https://www.electronjs.org/docs/latest/tutorial/security), [Tauri](https://v2.tauri.app/start/create-project/) and [Microsoft WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/working-with-local-content) are **host examples**, not runtimes bundled here. Recheck the host's runtime, platform and transitive notices against its final lockfiles and installers.
- The separate Windows optical program is not inside the npm SDK or staged web folder. A MinGW cross-build uses static linking. Before shipping an EXE, collect the **matching toolchain** terms, including [MinGW-w64](https://github.com/mingw-w64/mingw-w64/blob/master/COPYING), [winpthreads](https://github.com/mingw-w64/mingw-w64/blob/master/mingw-w64-libraries/winpthreads/COPYING), and [GCC runtime / libstdc++ exception](https://gcc.gnu.org/onlinedocs/libstdc%2B%2B/manual/license.html). The Debian build packages supply notices in `mingw-w64-common/copyright` and `gcc-mingw-w64-base/copyright` under `/usr/share/doc`; also include the referenced GPL text where applicable. Static code is not enumerated by a DLL import list. Check MSVC builds separately. No compiler redistribution rights are inferred here.

## Verification

The standalone MIT text has SHA-256 `d2efc5797d974d50e4a7e6270bd6564be163ce3406d58398c5ddbc886e08d669` (LF checkout). Check a fresh archive with `npm pack --ignore-scripts` followed by `tar -tf gravity-field-0.5.0.tgz`: both `package/lib/liquid-glass.js` and `package/third-party/BilalGursen-LiquidGlass-LICENSE.txt` must be present. The host staging script copies the same notice. Verify it again after changing the build pipeline: a minifier may strip comments.
