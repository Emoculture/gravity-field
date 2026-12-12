#pragma once
// Small x64-only projection for SDKs without C++/WinRT headers. ABI slot order
// and IIDs: Microsoft's windows.graphics.capture.h / windows.foundation.h and
// windows.graphics.directx.direct3d11.interop.h (links in DESKTOP-05.md).
// The MSVC build uses Microsoft's projection, not this file.
#include <shobjidl.h>
#include <roapi.h>
#include <winstring.h>
#include <asyncinfo.h>
#include <wrl/client.h>
#include <atomic>
#include <memory>
#include <functional>
#include <cwchar>
static_assert(sizeof(void*)==8);

extern "C" HRESULT WINAPI CreateDirect3D11DeviceFromDXGIDevice(IDXGIDevice*,IInspectable**);
namespace gf::abi {
inline void check_hresult(HRESULT hr) { if (FAILED(hr)) throw hr; }
[[noreturn]] inline void throw_hresult(HRESULT hr) { throw hr; }
[[noreturn]] inline void throw_last_error() { throw HRESULT_FROM_WIN32(GetLastError()); }
struct Size { INT32 Width, Height; };
struct event_token { INT64 value; };
struct Closable : IInspectable { virtual HRESULT STDMETHODCALLTYPE Close()=0; };
struct SurfaceAccess : IUnknown { virtual HRESULT STDMETHODCALLTYPE GetInterface(REFIID,void**)=0; };
struct Device : IInspectable {};
struct Item : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE get_DisplayName(HSTRING*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_Size(Size*)=0;
    virtual HRESULT STDMETHODCALLTYPE add_Closed(IUnknown*,event_token*)=0;
    virtual HRESULT STDMETHODCALLTYPE remove_Closed(event_token)=0;
};
struct Operation : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE put_Completed(IUnknown*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_Completed(IUnknown**)=0;
    virtual HRESULT STDMETHODCALLTYPE GetResults(Item**)=0;
};
struct Picker : IInspectable { virtual HRESULT STDMETHODCALLTYPE PickSingleItemAsync(Operation**)=0; };
struct Session : IInspectable { virtual HRESULT STDMETHODCALLTYPE StartCapture()=0; };
struct Session2 : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE get_IsCursorCaptureEnabled(boolean*)=0;
    virtual HRESULT STDMETHODCALLTYPE put_IsCursorCaptureEnabled(boolean)=0;
};
struct SessionFactory : IInspectable { virtual HRESULT STDMETHODCALLTYPE IsSupported(boolean*)=0; };
struct Frame : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE get_Surface(IInspectable**)=0;
    virtual HRESULT STDMETHODCALLTYPE get_SystemRelativeTime(INT64*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_ContentSize(Size*)=0;
};
struct Pool : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE Recreate(Device*,int,int,Size)=0;
    virtual HRESULT STDMETHODCALLTYPE TryGetNextFrame(Frame**)=0;
    virtual HRESULT STDMETHODCALLTYPE add_FrameArrived(IUnknown*,event_token*)=0;
    virtual HRESULT STDMETHODCALLTYPE remove_FrameArrived(event_token)=0;
    virtual HRESULT STDMETHODCALLTYPE CreateCaptureSession(Item*,Session**)=0;
};
struct PoolFactory : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE CreateFreeThreaded(Device*,int,int,Size,Pool**)=0;
};
struct ClosedEvent : IUnknown { virtual HRESULT STDMETHODCALLTYPE Invoke(Item*,IInspectable*)=0; };
}
__CRT_UUID_DECL(gf::abi::Closable,0x30d5a829,0x7fa4,0x4026,0x83,0xbb,0xd7,0x5b,0xae,0x4e,0xa9,0x9e)
__CRT_UUID_DECL(gf::abi::SurfaceAccess,0xa9b3d012,0x3df2,0x4ee3,0xb8,0xd1,0x86,0x95,0xf4,0x57,0xd3,0xc1)
__CRT_UUID_DECL(gf::abi::Device,0xa37624ab,0x8d5f,0x4650,0x9d,0x3e,0x9e,0xae,0x3d,0x9b,0xc6,0x70)
__CRT_UUID_DECL(gf::abi::Picker,0x5a1711b3,0xad79,0x4b4a,0x93,0x36,0x13,0x18,0xfd,0xde,0x35,0x39)
__CRT_UUID_DECL(gf::abi::Session2,0x2c39ae40,0x7d2e,0x5044,0x80,0x4e,0x8b,0x67,0x99,0xd4,0xcf,0x9e)
__CRT_UUID_DECL(gf::abi::SessionFactory,0x2224a540,0x5974,0x49aa,0xb2,0x32,0x08,0x82,0x53,0x6f,0x4c,0xb5)
__CRT_UUID_DECL(gf::abi::PoolFactory,0x589b103f,0x6bbc,0x5df5,0xa9,0x91,0x02,0xe2,0x8b,0x3b,0x66,0xd5)
__CRT_UUID_DECL(gf::abi::ClosedEvent,0xe9c610c0,0xa68c,0x5bd9,0x80,0x21,0x85,0x89,0x34,0x6e,0xee,0xe2)

namespace gf::abi {
template<class T>
struct com_ptr {
    Microsoft::WRL::ComPtr<T> p;
    com_ptr()=default;
    com_ptr(std::nullptr_t) {}
    T* get() const { return p.Get(); }
    T* operator->() const { return get(); }
    T** put() { return p.ReleaseAndGetAddressOf(); }
    void** put_void() { return reinterpret_cast<void**>(put()); }
    explicit operator bool() const { return get()!=nullptr; }
    template<class U> com_ptr<U> as() const {
        com_ptr<U> out;
        check_hresult(get()->QueryInterface(__uuidof(U),out.put_void()));
        return out;
    }
    void Close() const { check_hresult(as<Closable>()->Close()); }
};
struct Literal {
    HSTRING_HEADER storage{};
    HSTRING value{};
    explicit Literal(const wchar_t* text) {
        check_hresult(WindowsCreateStringReference(text,UINT32(std::wcslen(text)),&storage,&value));
    }
};
template<class T> com_ptr<T> factory(const wchar_t* name) {
    com_ptr<T> result;
    check_hresult(RoGetActivationFactory(Literal(name).value,__uuidof(T),result.put_void()));
    return result;
}
struct ClosedHandler final : ClosedEvent {
    std::atomic<ULONG> refs{1};
    std::function<void(Item*,IInspectable*)> callback;
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id,void** out) override {
        if (!out) return E_POINTER;
        *out=nullptr;
        if (id!=__uuidof(ClosedEvent) && id!=__uuidof(IUnknown) && id!=__uuidof(IAgileObject))
            return E_NOINTERFACE;
        *out=static_cast<ClosedEvent*>(this);
        AddRef(); return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++refs; }
    ULONG STDMETHODCALLTYPE Release() override {
        const ULONG n=--refs;
        if (!n) delete this;
        return n;
    }
    HRESULT STDMETHODCALLTYPE Invoke(Item* a,IInspectable* b) override { callback(a,b); return S_OK; }
};
struct GraphicsCaptureItem : com_ptr<Item> {
    using com_ptr::com_ptr;
    auto Size() const -> gf::abi::Size {
        gf::abi::Size result{};
        check_hresult(get()->get_Size(&result)); return result;
    }
    template<class Fn> event_token Closed(Fn fn) const {
        Microsoft::WRL::ComPtr<ClosedHandler> event;
        event.Attach(new ClosedHandler);
        event->callback=fn;
        event_token t{};
        check_hresult(get()->add_Closed(event.Get(),&t)); return t;
    }
    void Closed(event_token t) const { check_hresult(get()->remove_Closed(t)); }
};
struct Pending : com_ptr<Operation> {
    using com_ptr::com_ptr;
    AsyncStatus Status() const {
        AsyncStatus state{};
        check_hresult(as<IAsyncInfo>()->get_Status(&state)); return state;
    }
    void Cancel() const { check_hresult(as<IAsyncInfo>()->Cancel()); }
    GraphicsCaptureItem GetResults() const {
        GraphicsCaptureItem item;
        check_hresult(get()->GetResults(item.put())); return item;
    }
};
struct GraphicsCapturePicker : com_ptr<Picker> {
    using com_ptr::com_ptr;
    GraphicsCapturePicker() {
        com_ptr<IInspectable> obj;
        check_hresult(RoActivateInstance(Literal(L"Windows.Graphics.Capture.GraphicsCapturePicker").value,obj.put()));
        p=obj.as<Picker>().p;
    }
    Pending PickSingleItemAsync() const {
        Pending result;
        check_hresult(get()->PickSingleItemAsync(result.put())); return result;
    }
};
struct GraphicsCaptureSession : com_ptr<Session> {
    using com_ptr::com_ptr;
    static bool IsSupported() {
        boolean ok{};
        check_hresult(factory<SessionFactory>(L"Windows.Graphics.Capture.GraphicsCaptureSession")->IsSupported(&ok));
        return !!ok;
    }
    void IsCursorCaptureEnabled(bool v) const { check_hresult(as<Session2>()->put_IsCursorCaptureEnabled(v)); }
    void StartCapture() const { check_hresult(get()->StartCapture()); }
};
struct Direct3D11CaptureFrame : com_ptr<Frame> {
    using com_ptr::com_ptr;
    com_ptr<IInspectable> Surface() const {
        com_ptr<IInspectable> surface;
        check_hresult(get()->get_Surface(surface.put())); return surface;
    }
    Size ContentSize() const {
        Size size{};
        check_hresult(get()->get_ContentSize(&size)); return size;
    }
};
struct Direct3D11CaptureFramePool : com_ptr<Pool> {
    using com_ptr::com_ptr;
    static Direct3D11CaptureFramePool CreateFreeThreaded(com_ptr<Device> const& d,int fmt,int count,Size size) {
        auto statics=factory<PoolFactory>(L"Windows.Graphics.Capture.Direct3D11CaptureFramePool");
        Direct3D11CaptureFramePool pool;
        check_hresult(statics->CreateFreeThreaded(d.get(),fmt,count,size,pool.put())); return pool;
    }
    void Recreate(com_ptr<Device> const& d,int fmt,int count,Size size) const {
        check_hresult(get()->Recreate(d.get(),fmt,count,size));
    }
    GraphicsCaptureSession CreateCaptureSession(GraphicsCaptureItem const& item) const {
        GraphicsCaptureSession s;
        check_hresult(get()->CreateCaptureSession(item.get(),s.put())); return s;
    }
    Direct3D11CaptureFrame TryGetNextFrame() const {
        Direct3D11CaptureFrame frame;
        check_hresult(get()->TryGetNextFrame(frame.put())); return frame;
    }
};
}
