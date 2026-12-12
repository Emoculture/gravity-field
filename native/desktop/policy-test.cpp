#include "optical-policy.hpp"
#include <cassert>
#include <cmath>

using namespace gf;
static bool nearValue(float a, float b) { return std::abs(a-b) < .00001f; }

int main() {
    constexpr Extent display{3840,2160}, view{600,400};
    static_assert(!supported({0,1}) && !supported({8193,1}) && !supported({8192,8192}));
    static_assert(supported(display));
    static_assert(!mayAlign(false,1,display,display));
    static_assert(!mayAlign(true,2,display,display));
    static_assert(!mayAlign(true,1,view,display));
    static_assert(mayAlign(true,1,display,display));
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
