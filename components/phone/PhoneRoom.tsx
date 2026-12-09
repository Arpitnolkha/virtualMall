'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import VoiceWave from './VoiceWave';
import { WaitingAudio } from '@/lib/phone/waitingAudio';
import { PhoneSession } from '@/lib/phone/session';
import { readScene } from '@/lib/shopping/sceneMemory';
import { sections } from '@/lib/mall/showroomSections';
const labels: Record<string,string> = { briefing:'Briefing your representative. Your microphone is not being shared yet…',ready:'Preparing your microphone…',calling:'Calling support…',ringing:'Waiting for support to answer…',answered:'Support answered. Connecting audio…',connected:'Connected to support',ending:'Ending the phone call…',ended:'Call ended',failed:'Unable to connect' };
export default function PhoneRoom({id}: {id:string}) {
  const [state,setState] = useState('ready'), [error,setError] = useState(''), [product,setProduct] = useState<string|null>(null), [muted,setMuted] = useState(false), [background,setBackground] = useState('/showroom/headphones.webp');
  const [soundOn,setSoundOn] = useState(false);
  const waitingAudio = useRef<WaitingAudio|null>(null);
  const stopWaiting = () => { waitingAudio.current?.stop(); waitingAudio.current = null; };
  const waiting = ['ready','calling','ringing','answered','briefing'].includes(state);
  const session = useRef<PhoneSession|null>(null);
  const stop = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    let active = true, stopped = false, begun = false, polling = false, briefing = false, conversationReady = false;
    let rtc: PhoneSession | null = null;
    let key = '';
    const command = async (action: string, keepalive = false) => {
      const response = await fetch('/api/phone',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id,key}),keepalive,signal:AbortSignal.timeout(action === 'dial' ? 180000 : 15000)});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Call unavailable.');
      return data;
    };
    const end = async () => {
      stopped = true;
      stopWaiting();
      if (active) setState('ending');
      // Dispatch hang-up immediately: pagehide must not wait for RTC leave.
      const cleanup = rtc?.dispose().catch(() => {});
      void cleanup;
      if (!key) { if (active) setState('ended'); return; }
      try { const data = await command('end',true); if (active) setState(data.state); }
      catch { if (active) setError('Hang-up was not confirmed. Retry End call.'); }
    };
    stop.current = end;
    const poll = async () => {
      if (!active || polling || !key) return;
      polling = true;
      try {
        const data = await command('status');
        if (!active) return;
        setProduct(data.product);
        if (data.message) setError(data.message);
        if (['ended','failed'].includes(data.state)) {
          stopped = true; stopWaiting(); setState(data.state); await rtc?.dispose();
        } else if (!stopped) {
          setState(briefing ? 'briefing' : data.state === 'connected' && !conversationReady ? 'answered' : data.state);
        }
      } catch (error) {
        if (active && !stopped) { setError(error instanceof Error ? error.message : 'Lost call status.'); await end(); }
      } finally { polling = false; }
    };
    const start = setTimeout(() => { void (async () => {
      if (stopped) return;
      begun = true;
      try {
        key = sessionStorage.getItem(`phone:${id}`) || '';
        const scene = sections.find(s => s.id === readScene().zone);
        if (scene) setBackground(scene.imageSrc);
        if (!key) throw new Error('This call link is private to the requesting browser. Return to the showroom.');
        const existing = await command('status');
        if (!active || stopped) return;
        setProduct(existing.product);
        if (['ended','failed','ending'].includes(existing.state)) { stopped = true; setState(existing.state); return; }
        const response = await fetch('/api/phone',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'briefing',id,key}),signal:AbortSignal.timeout(45000)});
        if (!active || stopped) return;
        if (!response.ok) throw new Error('Could not prepare the representative briefing. No call was placed.');
        const audio = new File([await response.blob()],'handoff.mp3',{type:'audio/mpeg'});
        if (!active || stopped) return;
        const credentials = await command('join');
        if (!active || stopped) return;
        rtc = new PhoneSession(() => { if (active && !stopped) { conversationReady = true; setState('connected'); } },() => { if (active && !stopped) void end(); }, undefined, stopWaiting);
        session.current = rtc;
        await rtc.join(credentials,audio);
        if (!active || stopped) { await rtc.dispose(); return; }
        setState('calling');
        const data = await command('dial');
        if (!active || stopped || ['ended','failed','ending'].includes(data.state)) { await poll(); return; }
        briefing = true; setState('briefing');
        await rtc.brief();
        briefing = false;
        if (active && !stopped) await poll();
      } catch (error) {
        if (active && !stopped) {
          setError(error instanceof Error ? error.message : 'Please check microphone access.');
          await end();
          if (active) setState('failed');
        }
      }
    })(); },0);
    const interval = setInterval(() => void poll(),2000);
    const pagehide = () => { void end(); };
    window.addEventListener('pagehide',pagehide);
    return () => {
      active = false; stopped = true; clearTimeout(start); clearInterval(interval);
      window.removeEventListener('pagehide',pagehide);
      // StrictMode's discarded timer never starts; real departures release even a pre-RTC reservation.
      if (begun) void end();
      if (session.current === rtc) session.current = null;
    };
  },[id]);
  useEffect(() => {
    if (!waiting) return;
    const audio = new WaitingAudio(); waitingAudio.current = audio;
    let active = true;
    void audio.start().then(playing => { if (active) setSoundOn(playing); });
    return () => { active = false; audio.stop(); if (waitingAudio.current === audio) waitingAudio.current = null; };
  },[waiting,id]);
  useEffect(() => { waitingAudio.current?.update(state === 'briefing'); },[state]);
  const toggleSound = async () => {
    if (soundOn) { stopWaiting(); setSoundOn(false); return; }
    const audio = waitingAudio.current ?? new WaitingAudio(); waitingAudio.current = audio;
    audio.update(state === 'briefing'); setSoundOn(await audio.start());
  };
  const end = () => stop.current();
  const mute = async () => { try { await session.current?.mute(!muted); setMuted(!muted); } catch { setError('Microphone could not be changed.'); } };
  return <main className="commerce-page meeting-page phone-page" style={{backgroundImage:`linear-gradient(#0003,#0005),url("${background}")`}}>
    <section className="commerce-card meeting-card">
    <header className="meeting-topbar"><Link className="meeting-brand" href="/mall" onClick={() => void end()}>Maya’s ✳</Link><span>PERSONAL PHONE SUPPORT</span></header>
      <div className="phone-lounge">
        <div className="phone-call-card">
          <span className="eyebrow">PERSONAL ASSISTANCE · VOICE CALL</span>
          <VoiceWave active={state === 'connected' && !muted} waiting={waiting}/>
          <h1>{state === 'connected' ? 'You’re connected.' : ['ended','failed'].includes(state) ? 'Until next time.' : 'A little help is on its way.'}</h1>
          <p className="phone-status" role="status">{labels[state] || state}</p>
          <p className="phone-context">{product ? `Here to help with your ${product.toLowerCase()}.` : 'Your personal showroom support call.'}</p>
          <div className="phone-participants"><span>You <small>Showroom microphone</small></span><span aria-hidden="true">···</span><span>Support specialist <small>Joining by phone</small></span></div>
          <div className={`phone-privacy ${state === 'connected' && !muted ? 'is-live' : ''}`}><span aria-hidden="true">●</span> {state === 'connected' ? muted ? 'Your microphone is muted' : 'Your microphone is on · You can speak now' : 'Your microphone is private until you’re connected'}</div>
          {waiting && <button className="phone-sound" onClick={() => void toggleSound()} aria-pressed={soundOn}>{soundOn ? '♫ Waiting audio on · Turn off' : '♫ Play waiting audio'}</button>}
          {error && <p role="alert">{error}</p>}
          <div className="meeting-toolbar"><button onClick={() => void mute()} disabled={state !== 'connected'} aria-pressed={muted}>{muted ? 'Unmute' : 'Mute'}</button>{state === 'connected' && <button onClick={() => session.current?.resume()}>Enable audio</button>}<button className="meeting-end" onClick={() => void end()} disabled={state === 'ended'}>End call</button></div>
          {['ended','failed'].includes(state) && <Link className="phone-return" href="/mall">← Return to showroom</Link>}
          <small className="phone-footnote">{waiting ? 'Stay on this page. We’ll share your request with the representative before you join.' : 'A personal conversation, from the comfort of your showroom.'}</small>
        </div>
      </div>
    </section>
  </main>;
}
