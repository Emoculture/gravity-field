@echo off
setlocal
cd /d "%~dp0"
if not exist build mkdir build
where cl.exe >nul || exit /b 2
if exist "%WindowsSdkDir%bin\%WindowsSDKVersion%x64\fxc.exe" set "PATH=%WindowsSdkDir%bin\%WindowsSDKVersion%x64;%PATH%"
where fxc.exe >nul || exit /b 3
cl /nologo /std:c++20 /EHsc /W4 /utf-8 policy-test.cpp /Fobuild\policy-test.obj /Fe:build\policy-test.exe || exit /b 4
build\policy-test.exe || exit /b 5
fxc /nologo /T vs_5_0 /E vertexMain /O3 /Fh build\vertex.h /Vn kVertex optical.hlsl || exit /b 6
fxc /nologo /T ps_5_0 /E pixelMain /O3 /Fh build\pixel.h /Vn kPixel optical.hlsl || exit /b 7
cl /nologo /std:c++20 /permissive- /EHsc /W4 /utf-8 /O2 /MT /Ibuild main.cpp /Fobuild\main.obj /Fe:build\GravityDesktop.exe /link /SUBSYSTEM:WINDOWS windowsapp.lib user32.lib d3d11.lib dxgi.lib dcomp.lib dwmapi.lib wtsapi32.lib || exit /b 8
echo Built build\GravityDesktop.exe. Not launched. Capture is off until P and the Windows picker.
