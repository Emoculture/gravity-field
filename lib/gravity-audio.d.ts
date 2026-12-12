export type GravityAudioMode = 'off' | 'microphone' | 'stream' | 'node' | 'host';
/** All fields are normalized [0,1]. No PCM, FFT arrays, stream IDs or device information. */
export interface GravityAudioMetrics {
  /** Root mean square amplitude. */ readonly amplitude:number;
  /** Instant attack, smoothed release. */ readonly peak:number;
  /** Strongest spectral level in 20–250 Hz. */ readonly bass:number;
  /** Strongest spectral level in 250 Hz–4 kHz. */ readonly mid:number;
  /** Strongest spectral level in 4–20 kHz. */ readonly treble:number;
  /** Dominant frequency divided by Nyquist. Zero in silence. */ readonly frequency:number;
}
export type GravityAudioInput = Pick<GravityAudioMetrics,'amplitude'> & Partial<GravityAudioMetrics>;
export interface GravityAudioOptions {
  view?:Window;
  engine?:{setAudioLevel(level:number):void};
  onFrame?:(metrics:GravityAudioMetrics)=>void;
  onState?:(mode:GravityAudioMode)=>void;
  /** Per-frame retention at 60 Hz. Default .65, max effective .98. */ smoothing?:number;
  /** Gain on engine.setAudioLevel only, 0 to 16. Default 1. */ gain?:number;
}
export interface GravityAudio {
  readonly active:boolean;
  readonly mode:GravityAudioMode;
  readonly metrics:GravityAudioMetrics;
  /** Must be called directly from a gesture. Rejects on error; false if canceled. */
  startMicrophone():Promise<boolean>;
  /** Borrows the stream or node. The caller retains ownership and resumes its own context. */
  connect(source:AudioNode | MediaStream):Promise<boolean>;
  /** Replaces any live input. Host supplies levels, no RAF needed. Call stop() at end. */
  push(input:GravityAudioInput):boolean;
  set(options:Pick<GravityAudioOptions,'smoothing'|'gain'>):void;
  /** Disconnect, clear values, release any owned microphone and context. */
  stop():void;
  destroy():void;
}
export declare function createGravityAudio(options?:GravityAudioOptions):GravityAudio;
