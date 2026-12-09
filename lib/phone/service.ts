import { briefingAudio } from './briefingAudio';
import { readBriefing, spokenBriefing, type HandoffBriefing } from '@/lib/handoff/briefing';
import 'server-only';
import { randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';
import { RtcTokenBuilder, RtcRole } from 'agora-token';
import { phoneConfig } from './config';
import { products } from '@/lib/mall/products';
type State = 'ready' | 'calling' | 'ringing' | 'answered' | 'connected' | 'ending' | 'ended' | 'failed';
interface Call {
  id: string; key: string; webhookKey: string; channel: string; product: string | null;
  briefing: HandoffBriefing; state: State; expiresAt: number; lease: number; callid?: string; started: boolean; endRequested: boolean;
  message: string; config: ReturnType<typeof phoneConfig>; ending?: Promise<void>; dialing?: Promise<void>; audio?: Promise<Uint8Array>;
}
const equal = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x,y); };
const gateway = async (c: Call, payload: Record<string, unknown>) => {
  const response = await fetch('https://sipcm.agora.io/v1/api/pstn', { method: 'POST', headers: { Authorization: c.config.authorization, 'Content-Type': 'application/json' }, body: JSON.stringify({ appid: c.config.appId, ...payload }), signal: AbortSignal.timeout(payload.action === 'outbound' ? 150000 : 15000) });
  if (!response.ok) { console.warn('[PSTN] Gateway HTTP status', response.status); throw new Error('Gateway request failed'); }
  return response.json() as Promise<{ success: boolean; callid?: string; reason?: string }>;
};
export class PhoneService {
  private calls = new Map<string, Call>();
  create(productId: unknown, input?: unknown) {
    const briefing = readBriefing(input);
    const config = phoneConfig();
    for (const [id,c] of this.calls) if (c.expiresAt + 3600000 < Date.now() && ['ended','failed','ready'].includes(c.state)) this.calls.delete(id);
    // A fixed support line permits one active attempt on this demo server.
    if ([...this.calls.values()].some(c => !['ended','failed'].includes(c.state) && (c.started || c.lease > Date.now()))) throw new Error('Support is handling another call. Please try shortly.');
    if (this.calls.size >= 100) throw new Error('Phone support has reached its demo capacity.');
    const product = products.find(p => p.id === productId);
    if (productId != null && !product) throw new Error('Invalid product.');
    const id = randomUUID();
    const c: Call = { id, key: randomBytes(32).toString('hex'), webhookKey: randomBytes(32).toString('hex'), channel: `phone_${id.replaceAll('-','')}`, product: product?.name ?? null, briefing, state: 'ready', expiresAt: Date.now() + (config.seconds + 180) * 1000, lease: Date.now() + 60000, started: false, endRequested: false, message: '', config };
    this.calls.set(id,c);
    return { id, key: c.key };
  }
  private get(id: string) { const c = this.calls.get(id); if (!c) throw new Error('Phone session expired. Return to the showroom.'); return c; }
  authorize(id: string, key: string) { const c = this.get(id); if (!equal(c.key,key)) throw new Error('Phone session access denied.'); return c; }
  status(id: string, key: string) {
    const c = this.authorize(id,key);
    if (c.expiresAt <= Date.now() || c.lease <= Date.now()) void this.end(c).catch(() => {});
    else if (!c.endRequested && !['ended','failed'].includes(c.state)) c.lease = Date.now() + 30000;
    return { state: c.state, message: c.message, product: c.product, briefing: c.briefing, expiresAt: c.expiresAt };
  }
  credentials(id: string, key: string) {
    const c = this.authorize(id,key);
    if (c.endRequested || ['ended','failed'].includes(c.state) || c.expiresAt <= Date.now() || c.lease <= Date.now()) throw new Error('This phone session has ended.');
    return { appId: c.config.appId, channel: c.channel, uid: 1001, token: this.token(c,1001), expiresAt: c.expiresAt };
  }
  audio(id: string, key: string) {
    const c = this.authorize(id,key);
    if (c.endRequested || ['ended','failed'].includes(c.state) || c.expiresAt <= Date.now() || c.lease <= Date.now()) throw new Error('This phone session has ended.');
    return c.audio ??= briefingAudio(spokenBriefing(c.product,c.briefing));
  }
  private token(c: Call, uid: number) { const seconds = Math.max(60, Math.ceil((c.expiresAt-Date.now())/1000)); return RtcTokenBuilder.buildTokenWithUid(c.config.appId,c.config.certificate,c.channel,uid,RtcRole.PUBLISHER,seconds,seconds); }
  async dial(id: string, key: string) {
    const c = this.authorize(id,key);
    if (c.endRequested || ['ended','failed'].includes(c.state) || c.expiresAt <= Date.now() || c.lease <= Date.now()) throw new Error('This phone session has ended.');
    if (c.dialing) return c.dialing; // Duplicate callers await the same outcome.
    if (c.started) return; // Never replay a paid dial after timeout/retry.
    c.started = true; c.state = 'calling';
    c.dialing = this.placeCall(c);
    return c.dialing;
  }
  private async placeCall(c: Call) {
    const timer = setInterval(() => { if (Date.now() > c.lease || Date.now() > c.expiresAt) void this.end(c).catch(() => {}); if (['ended','failed'].includes(c.state)) clearInterval(timer); },5000);
    timer.unref?.();
    try {
      const result = await gateway(c, { action: 'outbound', token: this.token(c,2001), uid: '2001', channel: c.channel, region: c.config.region, prompt: 'false', to: c.config.to, from: c.config.from, sip: c.config.sip, timeout: String(c.config.seconds), audio_scenario: '0', webhook_url: `${c.config.base}/api/phone/webhook?id=${c.id}&key=${c.webhookKey}` });
      console.info('[PSTN] Outbound result', result.success === true ? 'success' : 'failed', typeof result.reason === 'string' && /^[a-zA-Z _-]{1,80}$/.test(result.reason) ? result.reason : '');
      if (result.success && result.callid) {
        c.callid = result.callid;
        if (c.endRequested) await this.end(c);
        else if (!['ended','failed'].includes(c.state)) c.state = 'connected';
      } else if (!['ended','failed'].includes(c.state)) {
        c.message = 'Support could not answer. Return to the showroom to try again.';
        // A callback may already have identified a real call. Do not abandon it.
        if (c.callid) await this.end(c);
        else c.state = 'failed';
      }
    } catch {
      if (c.state === 'ended') return;
      c.message = 'The call outcome could not be confirmed. Ending this attempt; do not redial yet.';
      // A timed-out HTTP request does not prove the telephone call failed.
      await this.end(c).catch(() => {});
    }
  }
  async stop(id: string, key: string) { await this.end(this.authorize(id,key)); }
  private async end(c: Call) {
    c.endRequested = true;
    if (c.state === 'ended' || c.state === 'failed') return;
    if (!c.started) { c.state = 'ended'; return; }
    c.state = 'ending';
    if (!c.callid) return; // Early callbacks have no callid; terminate as soon as one arrives.
    if (c.ending) return c.ending;
    c.ending = (async () => {
      let result;
      try { result = await gateway(c,{ action:'endcall',callid:c.callid }); }
      catch (error) {
        // A verified hang-up callback may arrive while endcall is in flight.
        if (c.state === 'ended') return;
        throw error;
      }
      if (c.state === 'ended') return;
      if (!result.success) throw new Error('Unable to confirm hang-up.');
      c.state = 'ended'; c.message = '';
    })();
    try { await c.ending; } finally { c.ending = undefined; }
  }
  async webhook(id: string, key: string, event: Record<string,unknown>) {
    const c = this.get(id);
    if (!equal(c.webhookKey,key)) throw new Error('Invalid callback.');
    if (event.appid !== c.config.appId || event.channel !== c.channel || String(event.uid) !== '2001') throw new Error('Invalid callback context.');
    if (typeof event.callid === 'string' && event.callid) {
      if (c.callid && c.callid !== event.callid) throw new Error('Invalid call identity.');
      c.callid = event.callid;
    }
    if (event.event === 'call_hangup') {
      const cause = typeof event.hangup_cause === 'string' && /^[A-Z_]{1,80}$/.test(event.hangup_cause) ? event.hangup_cause : 'UNKNOWN';
      console.info('[PSTN] Call ended', cause, 'session', c.id);
      if (!c.endRequested && c.state !== 'connected') c.message = `Support was not connected. Gateway result: ${cause}.`;
      c.state = 'ended'; return;
    }
    if (c.endRequested) { await this.end(c); return; }
    if (['ended','failed'].includes(c.state)) return;
    const state: Record<string, State> = { call_initiated:'calling',call_ringing:'ringing',call_answered:'answered',agora_bridge_start:'connected' };
    const next = state[String(event.event)];
    const order: State[] = ['ready','calling','ringing','answered','connected'];
    if (next && order.indexOf(next) > order.indexOf(c.state)) c.state = next;
  }
}
const root = globalThis as typeof globalThis & { phoneService?: PhoneService };
export const phoneService = root.phoneService ??= new PhoneService();
