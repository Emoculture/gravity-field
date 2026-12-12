#pragma once
#include <algorithm>
#include <cstdint>

namespace gf {
// Coordinates are physical *client* pixels. Never identify a capture item by title.
struct Extent { int w, h; };
constexpr bool supported(Extent s) {
    return s.w > 0 && s.h > 0 && s.w <= 8192 && s.h <= 8192 &&
           std::int64_t(s.w) * s.h <= 16'777'216;
}
constexpr bool same(Extent a, Extent b) { return a.w == b.w && a.h == b.h; }
// These rectangles are in the same PMv2, physical virtual-desktop coordinate
// system. Do not divide their origins or extents by the Windows zoom factor.
struct Box { int x,y; Extent size; };
constexpr bool contained(Box host,Box client) {
    return supported(host.size) && supported(client.size) &&
        client.x>=host.x && client.y>=host.y &&
        std::int64_t(client.x)+client.size.w<=std::int64_t(host.x)+host.size.w &&
        std::int64_t(client.y)+client.size.h<=std::int64_t(host.y)+host.size.h;
}
constexpr bool mayAlign(bool confirmed,bool pmv2,Extent selected,Box display,Box client) {
    return confirmed && pmv2 && same(selected,display.size) && contained(display,client);
}
// Time between UI-thread polls in milliseconds. 0 means kill the timer.
// The picker is an OS window and may own the foreground while it is open.
struct Cadence {
    bool picking,selected,live,active,eco,reduced,dirty;
    std::uint64_t sinceInputMs;
};
constexpr unsigned interval(Cadence c) {
    if (c.picking) return 80;
    if (!c.active) return 0;
    if (c.selected && !c.live) return 250;
    if (c.live && !c.dirty && c.sinceInputMs>=2000) return c.eco ? 66 : 33;
    if (c.live || c.dirty || (!c.reduced && c.sinceInputMs<2000)) return c.eco ? 33 : 16;
    return 0;
}
struct Mapping { float x, y, dx, dy; };
constexpr Mapping sampleMap(Extent view, Extent source, bool aligned, int left, int top) {
    if (!supported(source) || !supported(view)) return {};
    if (aligned) return {float(left)/source.w, float(top)/source.h, 1.f/source.w, 1.f/source.h};
    const float ratio = std::min(float(source.w)/view.w, float(source.h)/view.h);
    return {.5f*(1.f-view.w*ratio/source.w), .5f*(1.f-view.h*ratio/source.h),
            ratio/source.w, ratio/source.h};
}
constexpr Mapping alignedMap(Box display,Box client) {
    if (!contained(display,client)) return {};
    return sampleMap(client.size,display.size,true,client.x-display.x,client.y-display.y);
}
struct Safety {
    bool foreground, visible, minimized, excluded, sourceClosed;
    std::uint64_t sinceFreshMs;
};
constexpr bool allowLive(Safety s) {
    return s.foreground && s.visible && !s.minimized && s.excluded &&
           !s.sourceClosed && s.sinceFreshMs < 1500;
}
}
