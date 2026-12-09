/** Locally mixed music and pre-generated female announcements. No RTC output. */
export class WaitingAudio {
  private context?: AudioContext;
  private pending?: Promise<boolean>;
  private timer?: ReturnType<typeof setInterval>;
  private greeting?: ReturnType<typeof setTimeout>;
  private stopped = false;
  private speaking = false;
  private briefing = false;
  private musicGain?: GainNode;
  private clips?: AudioBuffer[];
  private nodes = new Set<AudioBufferSourceNode>();
  private abort = new AbortController();

  update(briefing: boolean) { this.briefing = briefing; }
  start(): Promise<boolean> {
    if (this.stopped) return Promise.resolve(false);
    if (this.pending) return this.pending;
    this.pending = this.begin().finally(() => { this.pending = undefined; });
    return this.pending;
  }
  private async begin(): Promise<boolean> {
    try {
      this.context ??= new AudioContext();
      const ctx = this.context;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        ctx.resume(),
        new Promise<void>(resolve => { timeout = setTimeout(resolve,400); }),
      ]).finally(() => clearTimeout(timeout));
      if (this.stopped || ctx.state !== 'running') return false;
      if (this.timer) return true;
      this.clips ??= await Promise.all(['showroom-lounge','waiting-welcome','waiting-briefing'].map(async name => {
        const response = await fetch(`/audio/${name}.mp3`,{signal:this.abort.signal});
        if (!response.ok) throw new Error('Waiting audio unavailable.');
        return ctx.decodeAudioData(await response.arrayBuffer());
      }));
      if (this.stopped) return false;
      const gain = this.musicGain = ctx.createGain();
      gain.gain.setValueAtTime(0,ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.24,ctx.currentTime+1.2);
      gain.connect(ctx.destination);
      const music = ctx.createBufferSource();
      music.buffer = this.clips[0]; music.loop = true; music.connect(gain);
      this.nodes.add(music); music.start();
      this.greeting = setTimeout(() => this.say(),5000);
      this.timer = setInterval(() => this.say(),30000);
      return true;
    } catch { return false; }
  }
  private say() {
    const ctx = this.context;
    if (this.stopped || this.speaking || !ctx || !this.clips || ctx.state !== 'running') return;
    this.speaking = true;
    this.musicGain?.gain.setTargetAtTime(0.045,ctx.currentTime,0.2);
    const speech = ctx.createBufferSource(), gain = ctx.createGain();
    speech.buffer = this.clips[this.briefing ? 2 : 1];
    gain.gain.value = 0.85; speech.connect(gain); gain.connect(ctx.destination);
    this.nodes.add(speech);
    speech.onended = () => {
      this.nodes.delete(speech); speech.disconnect(); gain.disconnect();
      this.speaking = false;
      if (!this.stopped) this.musicGain?.gain.setTargetAtTime(0.24,ctx.currentTime,0.6);
    };
    speech.start(ctx.currentTime+0.3);
  }
  stop() {
    if (this.stopped) return;
    this.stopped = true; this.abort.abort();
    clearInterval(this.timer); clearTimeout(this.greeting);
    // Silence synchronously, before the customer microphone is published.
    if (this.context && this.musicGain) {
      this.musicGain.gain.cancelScheduledValues(this.context.currentTime);
      this.musicGain.gain.setValueAtTime(0,this.context.currentTime);
    }
    for (const node of this.nodes) { try { node.stop(); node.disconnect(); } catch { /* Already stopped. */ } }
    this.nodes.clear();
    if (this.context) void this.context.close().catch(() => {});
  }
}
