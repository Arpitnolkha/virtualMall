import type { IAgoraRTCClient, IMicrophoneAudioTrack, IBufferSourceAudioTrack } from 'agora-rtc-sdk-ng';
import { preloadRtcSdk } from '@/lib/agora/rtcSession';
import type { MeetingCredentials } from '@/lib/handoff/meetingSession';
export class PhoneSession {
  private client?: IAgoraRTCClient;
  private mic?: IMicrophoneAudioTrack;
  private closed = false;
  private leaving?: Promise<void>;
  private briefing?: IBufferSourceAudioTrack;
  private conversationReady = false;
  private cancelBriefing?: () => void;
  constructor(private onAudio: () => void, private onLeft: () => void, private sdk = preloadRtcSdk, private beforeMicrophone: () => void = () => {}) {}
  async join(c: MeetingCredentials, audio?: File) {
    const {default:sdk} = await this.sdk();
    if (this.closed) throw new Error('Call ended.');
    sdk.setLogLevel(4); sdk.disableLogUpload();
    const client = this.client = sdk.createClient({mode:'rtc',codec:'vp8'});
    client.on('user-published',async (user,type) => {
      if (type !== 'audio' || String(user.uid) !== '2001') return;
      try { await client.subscribe(user,'audio'); if (!this.closed && this.conversationReady) { user.audioTrack?.play(); this.onAudio(); } } catch { /* User can retry playback with Enable audio. */ }
    });
    client.on('user-left',user => { if (!this.closed && String(user.uid) === '2001') this.onLeft(); });
    try {
      await client.join(c.appId,c.channel,c.token,c.uid);
      if (this.closed) { await client.leave(); throw new Error('Call ended.'); }
      const mic = await sdk.createMicrophoneAudioTrack({AEC:true,ANS:true,AGC:true});
      if (this.closed) { mic.close(); throw new Error('Call ended.'); }
      this.mic = mic;
      if (audio) {
        const track = await sdk.createBufferSourceAudioTrack({source:audio});
        if (this.closed) { track.close(); throw new Error('Call ended.'); }
        this.briefing = track;
      } else {
        this.conversationReady = true;
        await client.publish(mic);
      }
      if (this.closed) throw new Error('Call ended.');
    } catch (e) { await this.dispose(); throw e; }
  }
  async brief() {
    const track = this.briefing, client = this.client;
    if (!track || !client || this.closed) throw new Error('Briefing unavailable.');
    try {
      await client.publish(track);
      if (this.closed) throw new Error('Call ended.');
      await new Promise<void>((resolve,reject) => {
        let playing = false;
        const finish = (error?: Error) => { clearTimeout(timer); track.removeAllListeners('source-state-change'); this.cancelBriefing = undefined; if (error) reject(error); else resolve(); };
        const timer = setTimeout(() => finish(new Error('Briefing playback timed out.')),90000);
        this.cancelBriefing = () => finish(new Error('Call ended.'));
        track.on('source-state-change', state => { if (state === 'playing') playing = true; if (state === 'stopped' && playing) finish(); });
        // Publish to the representative only. Never call track.play() locally.
        try { track.startProcessAudioBuffer({loop:false}); } catch { finish(new Error('Briefing playback failed.')); }
      });
      if (this.closed) throw new Error('Call ended.');
      await client.unpublish(track);
      track.close(); this.briefing = undefined;
      if (this.closed || !this.mic) throw new Error('Call ended.');
      this.beforeMicrophone();
      await client.publish(this.mic);
      if (this.closed) throw new Error('Call ended.');
      this.conversationReady = true;
      this.resume(); this.onAudio();
    } catch (error) { await this.dispose(); throw error; }
  }
  async mute(muted: boolean) { if (!this.mic || this.closed || !this.conversationReady) throw new Error('Microphone unavailable.'); await this.mic.setEnabled(!muted); }
  resume() { if (!this.conversationReady || this.closed) return; this.client?.remoteUsers.forEach(u => u.audioTrack?.play()); }
  async dispose() {
    if (this.leaving) return this.leaving;
    this.closed = true;
    // A stopped/closed SDK track may throw; every remaining resource still needs cleanup.
    const safely = (action: () => void) => { try { action(); } catch { /* Continue releasing resources. */ } };
    safely(() => this.cancelBriefing?.());
    safely(() => this.briefing?.stopProcessAudioBuffer());
    safely(() => this.briefing?.close()); this.briefing = undefined;
    safely(() => this.mic?.stop()); safely(() => this.mic?.close()); this.mic = undefined;
    this.client?.remoteUsers.forEach(u => safely(() => u.audioTrack?.stop()));
    safely(() => this.client?.removeAllListeners());
    this.leaving = Promise.resolve().then(() => this.client?.leave()).then(() => {}).catch(() => {});
    return this.leaving;
  }
}
