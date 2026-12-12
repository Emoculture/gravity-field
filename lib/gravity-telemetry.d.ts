export interface FrameRates {engineHz:number; renderHz:number; drawsHz:number; spanMs:number}
export class GravityFrameMeter {
  reset():void;
  add(timestamp:number, options?:{rendered?:boolean;drawCalls?:number}):FrameRates;
  snapshot():FrameRates;
}
export function measureDisplayCadence(view?:Window, options?:{durationMs?:number;signal?:AbortSignal}):
  Promise<{medianMs:number;rafHz:number;samples:number;spanMs:number}|null>;
