// Gravity Field / opt-in optical experiment. No files, CPU readback or transport.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#define UNICODE
#define _UNICODE
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <windowsx.h>
#include <wtsapi32.h>
#include <shobjidl_core.h>
#include <d3d11.h>
#include <dxgi1_2.h>
#include <dcomp.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Graphics.h>
#include <winrt/Windows.Graphics.DirectX.h>
#include <winrt/Windows.Graphics.Capture.h>
#include <winrt/Windows.Graphics.DirectX.Direct3D11.h>
#include <windows.graphics.directx.direct3d11.interop.h>
#include <atomic>
#include <memory>
#include <string>
#include <utility>
#include "optical-policy.hpp"
#include "vertex.h"
#include "pixel.h"

using winrt::check_hresult;
using winrt::com_ptr;
namespace wc = winrt::Windows::Graphics::Capture;
namespace wf = winrt::Windows::Foundation;
namespace dx = winrt::Windows::Graphics::DirectX;
using Bridge = dx::Direct3D11::IDirect3DDevice;
using SurfaceAccess = ::Windows::Graphics::DirectX::Direct3D11::IDirect3DDxgiInterfaceAccess;
using gf::Extent;
constexpr auto pixelFormat = dx::DirectXPixelFormat::B8G8R8A8UIntNormalized;
constexpr auto bgra = DXGI_FORMAT_B8G8R8A8_UNORM;
static Extent dimensions(winrt::Windows::Graphics::SizeInt32 s) { return {s.Width,s.Height}; }
static Extent displaySize() { return {GetSystemMetrics(SM_CXSCREEN),GetSystemMetrics(SM_CYSCREEN)}; }
struct Uniforms {
    float w,h,time,dpi;
    gf::Mapping map;
    float clickX,clickY,age,gain;
    float live,refraction,cursorX,cursorY;
};
static_assert(sizeof(Uniforms)==64);

// One immediate context, owned exclusively by the UI thread.
struct Glass {
    com_ptr<ID3D11Device> device;
    com_ptr<ID3D11DeviceContext> context;
    com_ptr<IDCompositionDevice> compositor;
    com_ptr<IDCompositionTarget> target;
    com_ptr<IDCompositionVisual> visual;
    com_ptr<IDXGISwapChain1> chain;
    com_ptr<ID3D11RenderTargetView> view;
    com_ptr<ID3D11PixelShader> pixel;
    com_ptr<ID3D11VertexShader> vertex;
    com_ptr<ID3D11SamplerState> filter;
    com_ptr<ID3D11Buffer> params;
    com_ptr<ID3D11Texture2D> copy;
    com_ptr<ID3D11ShaderResourceView> source;
    Extent size{};

    explicit Glass(HWND hwnd) {
        constexpr D3D_FEATURE_LEVEL level=D3D_FEATURE_LEVEL_11_0;
        check_hresult(D3D11CreateDevice(nullptr,D3D_DRIVER_TYPE_HARDWARE,nullptr,
            D3D11_CREATE_DEVICE_BGRA_SUPPORT,&level,1,D3D11_SDK_VERSION,device.put(),nullptr,context.put()));
        auto gi = device.as<IDXGIDevice>();
        com_ptr<IDXGIAdapter> adapter;
        check_hresult(gi->GetAdapter(adapter.put()));
        com_ptr<IDXGIFactory2> factory;
        check_hresult(adapter->GetParent(__uuidof(IDXGIFactory2),factory.put_void()));
        DXGI_SWAP_CHAIN_DESC1 desc{};
        desc.Width=desc.Height=2;
        desc.Format=bgra;
        desc.SampleDesc.Count=1;
        desc.BufferUsage=DXGI_USAGE_RENDER_TARGET_OUTPUT;
        desc.BufferCount=2;
        desc.SwapEffect=DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL;
        desc.Scaling=DXGI_SCALING_STRETCH;
        desc.AlphaMode=DXGI_ALPHA_MODE_PREMULTIPLIED;
        check_hresult(factory->CreateSwapChainForComposition(device.get(),&desc,nullptr,chain.put()));
        check_hresult(DCompositionCreateDevice(gi.get(),__uuidof(IDCompositionDevice),compositor.put_void()));
        check_hresult(compositor->CreateTargetForHwnd(hwnd,TRUE,target.put()));
        check_hresult(compositor->CreateVisual(visual.put()));
        check_hresult(visual->SetContent(chain.get()));
        check_hresult(target->SetRoot(visual.get()));
        check_hresult(compositor->Commit());
        check_hresult(device->CreateVertexShader(kVertex,sizeof(kVertex),nullptr,vertex.put()));
        check_hresult(device->CreatePixelShader(kPixel,sizeof(kPixel),nullptr,pixel.put()));
        D3D11_SAMPLER_DESC sampler{};
        sampler.Filter=D3D11_FILTER_MIN_MAG_MIP_LINEAR;
        sampler.AddressU=sampler.AddressV=sampler.AddressW=D3D11_TEXTURE_ADDRESS_CLAMP;
        sampler.ComparisonFunc=D3D11_COMPARISON_NEVER;
        sampler.MaxAnisotropy=1;
        sampler.MaxLOD=D3D11_FLOAT32_MAX;
        check_hresult(device->CreateSamplerState(&sampler,filter.put()));
        D3D11_BUFFER_DESC cb{};
        cb.ByteWidth=sizeof(Uniforms);
        cb.Usage=D3D11_USAGE_DEFAULT;
        cb.BindFlags=D3D11_BIND_CONSTANT_BUFFER;
        check_hresult(device->CreateBuffer(&cb,nullptr,params.put()));
    }
    ~Glass() {
        target->SetRoot(nullptr);
        compositor->Commit();
    }
    Bridge bridge() const {
        auto gi = device.as<IDXGIDevice>();
        com_ptr<::IInspectable> inspectable;
        check_hresult(CreateDirect3D11DeviceFromDXGIDevice(gi.get(),inspectable.put()));
        return inspectable.as<Bridge>();
    }
    void resize(Extent s) {
        if (gf::same(size,s)) return;
        context->OMSetRenderTargets(0,nullptr,nullptr);
        view=nullptr;
        check_hresult(chain->ResizeBuffers(2,s.w,s.h,bgra,0));
        com_ptr<ID3D11Texture2D> surface;
        check_hresult(chain->GetBuffer(0,__uuidof(ID3D11Texture2D),surface.put_void()));
        check_hresult(device->CreateRenderTargetView(surface.get(),nullptr,view.put()));
        size=s;
    }
    void forget() noexcept {
        ID3D11ShaderResourceView* empty=nullptr;
        context->PSSetShaderResources(0,1,&empty);
        source=nullptr;
        copy=nullptr;
    }
    void upload(wc::Direct3D11CaptureFrame const& frame, Extent s) {
        com_ptr<ID3D11Texture2D> texture;
        auto raw=frame.Surface().as<SurfaceAccess>();
        check_hresult(raw->GetInterface(__uuidof(ID3D11Texture2D),texture.put_void()));
        D3D11_TEXTURE2D_DESC desc{};
        texture->GetDesc(&desc);
        if (desc.Width<UINT(s.w) || desc.Height<UINT(s.h) || desc.Format!=bgra || desc.SampleDesc.Count!=1)
            winrt::throw_hresult(E_INVALIDARG);
        if (!copy) {
            D3D11_TEXTURE2D_DESC owned{};
            owned.Width=s.w; owned.Height=s.h;
            owned.MipLevels=owned.ArraySize=owned.SampleDesc.Count=1;
            owned.Format=bgra;
            owned.BindFlags=D3D11_BIND_SHADER_RESOURCE;
            check_hresult(device->CreateTexture2D(&owned,nullptr,copy.put()));
            check_hresult(device->CreateShaderResourceView(copy.get(),nullptr,source.put()));
        }
        // Never sample the padding left undefined by WGC during window resizing.
        D3D11_BOX box{0,0,0,UINT(s.w),UINT(s.h),1};
        context->CopySubresourceRegion(copy.get(),0,0,0,0,texture.get(),0,&box);
    }
    void draw(Uniforms const& u) {
        D3D11_VIEWPORT viewport{0,0,u.w,u.h,0,1};
        context->RSSetViewports(1,&viewport);
        context->UpdateSubresource(params.get(),0,nullptr,&u,0,0);
        auto color=view.get();
        context->OMSetRenderTargets(1,&color,nullptr);
        context->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
        context->VSSetShader(vertex.get(),nullptr,0);
        context->PSSetShader(pixel.get(),nullptr,0);
        auto cb=params.get(); auto sampler=filter.get(); auto srv=source.get();
        context->PSSetConstantBuffers(0,1,&cb);
        context->PSSetSamplers(0,1,&sampler);
        context->PSSetShaderResources(0,1,&srv);
        context->Draw(3,0);
        ID3D11ShaderResourceView* empty=nullptr;
        context->PSSetShaderResources(0,1,&empty);
        check_hresult(chain->Present(1,0));
    }
};

struct Desktop {
    HWND window{};
    bool notifications{},aligned{},eco{},reduced{},selfExcluded{};
    std::unique_ptr<Glass> glass;
    wc::GraphicsCapturePicker picker{nullptr};
    wf::IAsyncOperation<wc::GraphicsCaptureItem> pending{nullptr};
    wc::GraphicsCaptureItem item{nullptr};
    wc::Direct3D11CaptureFramePool pool{nullptr};
    wc::GraphicsCaptureSession session{nullptr};
    Bridge bridge{nullptr};
    winrt::event_token token{};
    std::shared_ptr<std::atomic_bool> closed;
    Extent sourceSize{};
    POINT pointer{300,120}, pulse{300,120};
    ULONGLONG fresh{},pulseAt{},lastDraw{},zero{GetTickCount64()};

    void caption(const wchar_t* text) {
        SetWindowTextW(window,text);
    }
    void status() {
        if (session) caption(aligned ? L"LIVE 1:1 | Esc stop · A preview · E cadence"
                                    : L"LIVE preview | Esc stop · A align · E cadence");
        else if (item) caption(L"Selected · Enter to start capture / Esc cancel");
        else if (pending) caption(L"Choose a source in Windows · capture OFF");
        else caption(L"Gravity Desktop · P choose source · click ripple · E cadence");
    }
    bool excludeSelf() {
        // GetWindowDisplayAffinity requires a layered HWND; this one uses
        // NOREDIRECTIONBITMAP. Require the documented setter to succeed.
        if (!selfExcluded) selfExcluded=!!SetWindowDisplayAffinity(window,WDA_EXCLUDEFROMCAPTURE);
        return selfExcluded;
    }
    bool visible() const { return IsWindowVisible(window) && !IsIconic(window); }
    bool foreground() const { return GetForegroundWindow()==window && visible(); }
    void render() {
        if (!glass) return;
        RECT rect{};
        if (!GetClientRect(window,&rect) || rect.right<1 || rect.bottom<1) return;
        const Extent view{int(rect.right),int(rect.bottom)};
        if (!gf::supported(view)) winrt::throw_hresult(E_INVALIDARG);
        glass->resize(view);
        POINT origin{};
        if (!ClientToScreen(window,&origin)) winrt::throw_last_error();
        const auto now=GetTickCount64();
        const bool live=session && glass->source;
        auto map=gf::sampleMap(view,sourceSize,aligned,origin.x,origin.y);
        Uniforms u{float(view.w),float(view.h),reduced?0.f:float((now-zero)%3600000)/1000,
            float(GetDpiForWindow(window))/96, map,
            float(pulse.x),float(pulse.y),float(std::min<ULONGLONG>(now-pulseAt,2000))/1000,
            !reduced && pulseAt ? 1.f:0.f, live?1.f:0.f,1.f,float(pointer.x),float(pointer.y)};
        glass->draw(u);
        lastDraw=now;
    }
    void stop(const wchar_t* reason) noexcept {
        if (pending) { try { pending.Cancel(); } catch (...) {} }
        pending=nullptr; picker=nullptr;
        if (session) { try { session.Close(); } catch (...) {} }
        session=nullptr;
        if (pool) { try { pool.Close(); } catch (...) {} }
        pool=nullptr;
        if (item && closed) { try { item.Closed(token); } catch (...) {} }
        closed.reset(); item=nullptr; bridge=nullptr;
        sourceSize={}; aligned=false; fresh=0;
        if (glass) {
            glass->forget();
            try { render(); } catch (...) { glass.reset(); }
        }
        caption(glass ? reason : L"Graphics unavailable · capture OFF · R retry");
    }
    void create() {
        stop(L"Capture OFF");
        glass.reset();
        BOOL animate=TRUE;
        SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION,0,&animate,0);
        reduced=!animate;
        glass=std::make_unique<Glass>(window);
        render();
        status();
    }
    void choose() {
        if (!foreground() || !glass || pending || item || session) return;
        if (!notifications || !excludeSelf() || !wc::GraphicsCaptureSession::IsSupported()) {
            stop(L"Capture unavailable · local field only");
            return;
        }
        picker=wc::GraphicsCapturePicker{};
        check_hresult(picker.as<::IInitializeWithWindow>()->Initialize(window));
        pending=picker.PickSingleItemAsync();
        status();
    }
    void selection() {
        const auto state=pending.Status();
        if (state==wf::AsyncStatus::Started) return;
        if (state==wf::AsyncStatus::Completed) item=pending.GetResults();
        pending=nullptr; picker=nullptr;
        if (!item) { stop(L"Capture OFF · P choose source"); return; }
        sourceSize=dimensions(item.Size());
        if (!gf::supported(sourceSize)) { stop(L"Invalid or oversized source · capture OFF"); return; }
        closed=std::make_shared<std::atomic_bool>(false);
        token=item.Closed([flag=closed](auto const&,auto const&) noexcept { flag->store(true); });
        // The picker does not start capture. Enter is a second, explicit consent action.
        status();
    }
    void begin() {
        if (!item || session || !foreground() || !glass) return;
        if (!notifications || !excludeSelf() || !closed || closed->load()) {
            stop(L"Capture blocked · P choose source"); return;
        }
        bridge=glass->bridge();
        pool=wc::Direct3D11CaptureFramePool::CreateFreeThreaded(bridge,pixelFormat,2,
            {sourceSize.w,sourceSize.h});
        session=pool.CreateCaptureSession(item);
        session.IsCursorCaptureEnabled(false);
        fresh=GetTickCount64();
        status(); // Keep the OS capture border and a visible title-bar indicator.
        session.StartCapture();
    }
    void align() {
        aligned=gf::mayAlign(!aligned,GetSystemMetrics(SM_CMONITORS),sourceSize,displaySize());
        status();
    }
    void consume() {
        auto frame=pool.TryGetNextFrame();
        if (!frame) return;
        const auto size=dimensions(frame.ContentSize());
        if (!gf::same(size,sourceSize)) {
            frame.Close(); frame=nullptr;
            glass->forget();
            aligned=false;
            if (!gf::supported(size)) { stop(L"Invalid source size · capture OFF"); return; }
            sourceSize=size;
            pool.Recreate(bridge,pixelFormat,2,{size.w,size.h});
            status();
            render();
            return;
        }
        glass->upload(frame,size);
        frame.Close();
        fresh=GetTickCount64();
    }
    void tick() {
        if (pending) selection();
        if (closed && closed->load()) { stop(L"Source closed · capture OFF"); return; }
        auto now=GetTickCount64();
        if (session && !gf::allowLive({GetForegroundWindow()==window,!!IsWindowVisible(window),
                !!IsIconic(window),selfExcluded,closed->load(),now-fresh})) {
            stop(L"Inactive or stalled · capture OFF · P choose source"); return;
        }
        if (!visible() || !glass || !foreground()) return;
        if (now-lastDraw<(eco?32u:15u)) return;
        if (session) consume();
        if (session || !reduced) render();
    }
    LRESULT message(UINT event,WPARAM key,LPARAM data) {
        switch (event) {
        case WM_CREATE:
            notifications=!!WTSRegisterSessionNotification(window,NOTIFY_FOR_THIS_SESSION);
            if (!SetTimer(window,1,16,nullptr)) return -1;
            create(); return 0;
        case WM_TIMER: if (key==1) tick(); return 0;
        case WM_ACTIVATE:
            if (LOWORD(key)==WA_INACTIVE && (item || session)) stop(L"Focus lost · capture OFF");
            break; // Let DefWindowProc put keyboard focus on the active window.
        case WM_KILLFOCUS:
            if (session) stop(L"Focus lost · capture OFF");
            return 0;
        case WM_SHOWWINDOW:
            if (!key && (session || item || pending)) stop(L"Hidden · capture OFF");
            break;
        case WM_SIZE:
            if (key==SIZE_MINIMIZED) stop(L"Minimized · capture OFF");
            else render();
            return 0;
        case WM_WTSSESSION_CHANGE:
        case WM_DISPLAYCHANGE:
        case WM_ENDSESSION:
            stop(L"System change · capture OFF"); return 0;
        case WM_POWERBROADCAST:
            if (key==PBT_APMSUSPEND) stop(L"Suspended · capture OFF");
            return TRUE;
        case WM_DPICHANGED: {
            auto r=reinterpret_cast<RECT const*>(data);
            SetWindowPos(window,nullptr,r->left,r->top,r->right-r->left,r->bottom-r->top,
                SWP_NOZORDER|SWP_NOACTIVATE);
            return 0;
        }
        case WM_SETTINGCHANGE:
            if (key==SPI_SETCLIENTAREAANIMATION) {
                BOOL animate=TRUE;
                SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION,0,&animate,0);
                reduced=!animate;
                render();
            }
            break;
        case WM_MOUSEMOVE:
        case WM_LBUTTONDOWN:
            pointer={GET_X_LPARAM(data),GET_Y_LPARAM(data)};
            if (event==WM_LBUTTONDOWN) { pulseAt=GetTickCount64(); pulse=pointer; }
            return 0;
        case WM_KEYDOWN:
            if (data&(1L<<30)) return 0;
            if (key=='P') choose();
            if (key==VK_RETURN) begin();
            if (key==VK_ESCAPE) stop(L"Capture OFF · P choose source");
            if (key=='A' && session) align();
            if (key=='R' && !pending && !item) create();
            if (key=='E') eco=!eco;
            return 0;
        case WM_DESTROY:
            KillTimer(window,1);
            stop(L"Capture OFF");
            glass.reset();
            if (notifications) WTSUnRegisterSessionNotification(window);
            PostQuitMessage(0);
            return 0;
        }
        return DefWindowProcW(window,event,key,data);
    }
};

static LRESULT CALLBACK route(HWND window,UINT event,WPARAM key,LPARAM data) noexcept {
    auto app=reinterpret_cast<Desktop*>(GetWindowLongPtrW(window,GWLP_USERDATA));
    if (event==WM_NCCREATE) {
        app=static_cast<Desktop*>(reinterpret_cast<CREATESTRUCTW*>(data)->lpCreateParams);
        app->window=window;
        SetWindowLongPtrW(window,GWLP_USERDATA,reinterpret_cast<LONG_PTR>(app));
    }
    if (!app) return DefWindowProcW(window,event,key,data);
    try { return app->message(event,key,data); }
    catch (...) {
        app->stop(L"Source or device unavailable · capture OFF · P choose / R retry");
        return 0;
    }
}
int WINAPI wWinMain(HINSTANCE instance,HINSTANCE,PWSTR,int show) {
    try {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        winrt::init_apartment(winrt::apartment_type::single_threaded);
        Desktop app;
        WNDCLASSW cls{};
        cls.lpfnWndProc=route;
        cls.hInstance=instance;
        cls.lpszClassName=L"GravityFieldOpticalWindow";
        cls.hCursor=LoadCursorW(nullptr,IDC_ARROW);
        if (!RegisterClassW(&cls)) return 1;
        auto window=CreateWindowExW(WS_EX_NOREDIRECTIONBITMAP,cls.lpszClassName,L"Gravity Desktop",
            WS_OVERLAPPEDWINDOW,CW_USEDEFAULT,CW_USEDEFAULT,810,500,nullptr,nullptr,instance,&app);
        if (!window) return 2;
        ShowWindow(window,show);
        MSG msg{};
        while (GetMessageW(&msg,nullptr,0,0)>0) {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        return 0;
    } catch (...) { return 3; }
}
