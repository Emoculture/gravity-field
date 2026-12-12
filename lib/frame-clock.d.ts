export declare function requestFrame(view: Pick<Window,'requestAnimationFrame'|'cancelAnimationFrame'>, callback: FrameRequestCallback, priority?: number): number;
export declare function cancelFrame(view: Pick<Window,'requestAnimationFrame'|'cancelAnimationFrame'>, id: number): void;
