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
constexpr bool mayAlign(bool explicitlyEnabled, int monitors, Extent selected, Extent display) {
    return explicitlyEnabled && monitors == 1 && supported(selected) && same(selected, display);
}
struct Mapping { float x, y, dx, dy; };
constexpr Mapping sampleMap(Extent view, Extent source, bool aligned, int left, int top) {
    if (!supported(source) || !supported(view)) return {};
    if (aligned) return {float(left)/source.w, float(top)/source.h, 1.f/source.w, 1.f/source.h};
    const float ratio = std::min(float(source.w)/view.w, float(source.h)/view.h);
    return {.5f*(1.f-view.w*ratio/source.w), .5f*(1.f-view.h*ratio/source.h),
            ratio/source.w, ratio/source.h};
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
