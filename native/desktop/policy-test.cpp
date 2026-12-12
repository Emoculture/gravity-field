#include "optical-policy.hpp"
#include <cassert>
#include <cmath>

using namespace gf;
static bool nearValue(float a, float b) { return std::abs(a-b) < .00001f; }

int main() {
    constexpr Extent display{3840,2160}, view{600,400};
    static_assert(!supported({0,1}) && !supported({8193,1}) && !supported({8192,8192}));
    static_assert(supported(display));
    constexpr Box left{-3840,-400,display}, pane{-3540,0,view};
    static_assert(!mayAlign(false,true,display,left,pane));
    static_assert(!mayAlign(true,false,display,left,pane));
    static_assert(!mayAlign(true,true,view,left,pane));
    static_assert(mayAlign(true,true,display,left,pane));
    static_assert(contained(left,left));
    static_assert(!contained(left,{-599,0,view})); // Crossing by 1 px.
    static_assert(!contained(left,{-3841,-400,view}));
    static_assert(!contained(left,{-3500,-401,view}));
    static_assert(!contained(left,{-3500,1361,view}));
    static_assert(!contained(left,{0,0,view})); // Other monitor, identical resolution.
    static_assert(!contained(left,{0,0,{0,0}}));
    static_assert(!contained({0,0,display},{2147483640,0,view}));
    constexpr auto m1=alignedMap(left,pane);
    assert(nearValue(m1.x*3840,300) && nearValue(m1.y*2160,400));
    for (int dpi : {96,120,144,192}) {
        // PMv2 maps a 384x240 DIP client to different physical extents.
        Box b{2080,-300,{384*dpi/96,240*dpi/96}};
        auto map=alignedMap({1920,-480,display},b);
        assert(nearValue(map.x*3840,160) && nearValue(map.y*2160,180));
        assert(nearValue(map.dx*3840,1) && nearValue(map.dy*2160,1));
    }
    static_assert(interval({true,false,false,false,false,false,false,0})==80);
    static_assert(interval({false,false,false,false,false,false,true,0})==0);
    static_assert(interval({false,false,false,true,false,false,false,2000})==0);
    static_assert(interval({false,false,false,true,false,true,false,50})==0);
    static_assert(interval({false,false,false,true,true,true,true,50})==33);
    static_assert(interval({false,true,true,true,true,false,false,2000})==66);
    static_assert(interval({false,true,true,true,false,false,true,0})==16);
    static_assert(interval({false,true,false,true,false,false,false,50})==250);
    static_assert(allowLive({true,true,false,true,false,1499}));
    static_assert(!allowLive({true,true,false,true,false,1500}));
    static_assert(!allowLive({false,true,false,true,false,0}));
    static_assert(!allowLive({true,false,false,true,false,0}));
    static_assert(!allowLive({true,true,true,true,false,0}));
    static_assert(!allowLive({true,true,false,false,false,0}));
    static_assert(!allowLive({true,true,false,true,true,0}));
    auto a = sampleMap(view,display,true,-38,230);
    assert(nearValue(a.x + 38*a.dx,0) && nearValue(a.y,230.f/display.h));
    assert(nearValue(a.dx*display.w,1) && nearValue(a.dy*display.h,1));
    for (Extent src : {display, view, Extent{500,1000}, Extent{1400,300}}) {
        auto m = sampleMap(view,src,false,-200,-100);
        assert(nearValue(m.x+m.dx*300,.5f) && nearValue(m.y+m.dy*200,.5f));
        assert(nearValue(m.dx*src.w,m.dy*src.h));
        assert(m.x>=-1e-6f && m.y>=-1e-6f);
    }
}
