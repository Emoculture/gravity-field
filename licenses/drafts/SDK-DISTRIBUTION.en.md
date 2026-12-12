# Gravity Field SDK Distribution Rules — DRAFT

**Not in force as commercial terms.** Third-party licenses and any existing OSS rights remain in force regardless of this document.

1. For a Free release use only the separately authorized manifest, not the private monorepo. Carry the confirmed Gravity Free MIT text and applicable third-party notices in source, archive and application distributions. MIT Free may be bundled into a closed-source or commercial product without a Pro entitlement.
2. Keep the upstream Liquid Glass MIT notice with substantial copies, including generated bundles. If optional React code, Electron, Tauri or WebView2 is packaged with the host, inventory the actual resolved versions, transitives, browser runtime, attribution and notices separately. A host example is not a redistribution permission for host binaries.
3. For Pro, distribute no standalone proprietary components or signer material by default pending a signed agreement. The future order should identify approved versions and forms of redistribution (SDK/source vs embedded runtime), named applications, territories, support, and recipients. Redistribution restrictions do not apply to open components independently available under their licenses.
4. Do not distribute demo keys, production signing keys, private issue/CI notes, maps, full repository metadata or unreviewed output. Review an isolated consumer build and compare it with the export manifest before signing or hosting it.
