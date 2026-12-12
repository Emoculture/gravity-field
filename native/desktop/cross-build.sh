#!/usr/bin/env bash
# Linux → Windows x64. No SDK or C++/WinRT installation required for this path.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build
cxx="${CXX:-x86_64-w64-mingw32-g++-posix}"
rc="${WINDRES:-x86_64-w64-mingw32-windres}"
# windres invokes the target preprocessor; do not resolve it via host gcc.
printf '%s\n' '101 RCDATA "optical.hlsl"' > build/optics.rc
"$rc" --preprocessor="$cxx" --preprocessor-arg=-E --preprocessor-arg=-xc \
  -I . build/optics.rc -O coff -o build/optics.o
"$cxx" -std=c++20 -Wall -Wextra -O2 -municode -mwindows -static -s -Wl,--no-insert-timestamp \
  main.cpp build/optics.o -o build/GravityDesktop.exe \
  -ld3d11 -ldxgi -ldcomp -ldwmapi -ld3dcompiler_47 -lruntimeobject -lwtsapi32 -luuid
sha256sum build/GravityDesktop.exe
