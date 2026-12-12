// BGRA8 SDR source and premultiplied-alpha DirectComposition output.
Texture2D<float4> backdrop : register(t0);
SamplerState linearClamp : register(s0);
cbuffer Lens : register(b0) {
    float4 stage;     // width, height, time in seconds, dpi/96
    float4 mapping;   // capture UV origin.xy and UV per client pixel.zw
    float4 pulse;     // ripple center.xy, age, strength
    float4 optical;   // live frame valid, refraction, pointer.x, pointer.y
};
float4 vertexMain(uint index : SV_VertexID) : SV_Position {
    float2 p = float2((index << 1) & 2, index & 2);
    return float4(p * float2(2,-2) + float2(-1,1), 0, 1);
}
float sdPanel(float2 p, float2 size, float radius) {
    float2 q = abs(p) - size + radius;
    return length(max(q,0)) + min(max(q.x,q.y),0) - radius;
}
float3 sampleField(float2 p) {
    float2 uv = mapping.xy + p*mapping.zw;
    if (optical.x > .5 && all(uv>=0) && all(uv<=1))
        return backdrop.SampleLevel(linearClamp,uv,0).rgb;
    // Local vector field only: never hold or sample an old frame on failure.
    float2 q = (p-stage.xy*.5) / max(1.0,stage.y);
    float bands = sin(95*q.y + 7*cos(4*q.x + .21*stage.z) - .32*stage.z);
    float soft = .5+.5*cos(q.x*4 - q.y*2 + .24*stage.z);
    float3 col = lerp(float3(.025,.055,.09),float3(.22,.37,.31),soft);
    return col + pow(max(0,bands),10.0)*lerp(float3(.53,.43,.33),float3(.32,.54,.48),soft);
}
float4 pixelMain(float4 sv : SV_Position) : SV_Target {
    float2 p = sv.xy, center = stage.xy*.5, pos = p-center;
    float dp = stage.w;
    float2 size = max(center-12*dp,2);
    float radius = min(46*dp, .6*min(size.x,size.y));
    float d = sdPanel(pos,size,radius);
    float alpha = saturate(.5-d);
    float2 norm = normalize(float2(ddx(d),ddy(d))+float2(1e-6,1e-6));
    if (alpha<=0) return 0;
    float rim = saturate(1+d/(.85*radius));
    float2 v = p-pulse.xy;
    float wave = length(v)/dp - 340*pulse.z;
    float slope = sin(.12*wave)*exp(-.00027*wave*wave - 1.65*pulse.z)*pulse.w;
    float2 toward = v/max(length(v),1);
    float2 bend = (norm * (rim*rim*21) + toward*slope*24 + .018*pos/dp)*dp*optical.y;
    float3 light = sampleField(p-bend);
    light.r = sampleField(p-1.045*bend).r;
    light.b = sampleField(p-.955*bend).b;
    float gleam = pow(saturate(.5+.5*dot(norm,normalize(optical.zw-center+.001))),5);
    float hairline = exp(-abs(d+1.5*dp)/dp);
    float3 tint = float3(.82,.93,.97);
    light = light*.92 + tint*(.055 + rim*rim*(.06+.33*gleam) + hairline*.42 + abs(slope)*.12);
    // Keep source pixels opaque inside the lens. Transparent pixels outside it
    // are filled by the OS compositor, not by a second copy of the desktop.
    return float4(saturate(light)*alpha,alpha);
}
