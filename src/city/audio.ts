/** Sonido sintetizado (sin ficheros): motor 3 cilindros, rodadura, intermitente y claxon. */
export function createAudio() {
  let ctx: AudioContext | null = null, ticked = false;
  let motor: OscillatorNode[] = [], filter: BiquadFilterNode, engine: GainNode, road: GainNode, horn: GainNode;
  const gain = (to: AudioNode): GainNode => { const g = ctx!.createGain(); g.gain.value = 0; g.connect(to); return g; };
  const osc = (type: OscillatorType, hz: number, to: AudioNode): OscillatorNode => { const o = ctx!.createOscillator(); o.type = type; o.frequency.value = hz; o.connect(to); o.start(); return o; };
  return {
    /** Los navegadores solo permiten audio tras una pulsación. */
    start(): void {
      if (ctx || typeof AudioContext === 'undefined') return;
      ctx = new AudioContext();
      engine = gain(ctx.destination);
      filter = ctx.createBiquadFilter(); filter.connect(engine);
      motor = [osc('sawtooth', 24, filter), osc('square', 12, filter)];
      horn = gain(ctx.destination); osc('square', 420, horn); osc('square', 520, horn);
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource(), low = ctx.createBiquadFilter();
      noise.buffer = buffer; noise.loop = true; low.frequency.value = 500;
      road = gain(ctx.destination); noise.connect(low); low.connect(road); noise.start();
    },
    update(rpm: number, running: boolean, throttle: boolean, kmh: number, honk: boolean, blink: boolean): void {
      if (!ctx) return;
      const t = ctx.currentTime, hz = Math.max(10, (rpm / 60) * 1.5);
      motor[0]!.frequency.setTargetAtTime(hz, t, 0.03); motor[1]!.frequency.setTargetAtTime(hz / 2, t, 0.03);
      filter.frequency.setTargetAtTime(150 + rpm * (throttle ? 0.35 : 0.15), t, 0.05);
      engine.gain.setTargetAtTime(running || rpm > 100 ? (throttle ? 0.14 : 0.07) : 0, t, 0.05);
      road.gain.setTargetAtTime(Math.min(0.25, kmh / 500), t, 0.1);
      horn.gain.setTargetAtTime(honk ? 0.08 : 0, t, 0.01);
      if (blink !== ticked) {
        ticked = blink;
        const g = gain(ctx.destination), o = osc('triangle', blink ? 1500 : 1100, g);
        g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04); o.stop(t + 0.05);
        o.onended = () => g.disconnect();
      }
    },
    dispose(): void { void ctx?.close(); ctx = null; },
  };
}
