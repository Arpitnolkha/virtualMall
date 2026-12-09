import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './shopping-loader.mjs';
function fixture(blocked=false) {
 const ops=[],intervals=new Map(),timeouts=new Map(),sources=[];let serial=0;
 class AudioContext {
  state=blocked?'suspended':'running';currentTime=0;destination={};
  async resume(){} async close(){this.state='closed';ops.push('close');}
  async decodeAudioData(b){return {name:new TextDecoder().decode(b)};}
  createBufferSource(){const s={connect(){},disconnect(){},start(){ops.push(['start',this.buffer.name]);},stop(){ops.push('stop');}};sources.push(s);return s;}
  createGain(){return {gain:{setValueAtTime(v){ops.push(['gain',v]);},linearRampToValueAtTime(){},setTargetAtTime(v){ops.push(['duck',v]);},cancelScheduledValues(){}},connect(){},disconnect(){}};}
 }
 const {WaitingAudio}=loader({}, {}, {AudioContext,AbortController,
  fetch:async url=>{ops.push(['fetch',url]);return new Response(url);},
  setTimeout:(f,ms)=>{const id=++serial;timeouts.set(id,{f,ms});return id;},clearTimeout:id=>timeouts.delete(id),
  setInterval:f=>{const id=++serial;intervals.set(id,f);return id;},clearInterval:id=>intervals.delete(id)
 })('lib/phone/waitingAudio.ts');
 return {audio:new WaitingAudio(),ops,intervals,timeouts,sources};
}
test('music loops, female briefing clip ducks music, and stop silences all sources',async()=>{
 const f=fixture();assert.equal(await f.audio.start(),true);assert.equal(f.sources[0].loop,true);
 assert.equal(f.sources[0].buffer.name,'/audio/showroom-lounge.mp3');
 f.audio.update(true);[...f.timeouts.values()].find(t=>t.ms===5000).f();
 assert.equal(f.sources[1].buffer.name,'/audio/waiting-briefing.mp3');assert.ok(f.ops.some(x=>x[0]==='duck'&&x[1]===0.045));
 f.sources[1].onended();assert.ok(f.ops.some(x=>x[0]==='duck'&&x[1]===0.24));
 f.audio.stop();assert.ok(f.ops.includes('close'));assert.equal(f.intervals.size,0);assert.equal(await f.audio.start(),false);
});
test('autoplay blocked offers retry without loading or playing audio',async()=>{
 const f=fixture(true);assert.equal(await f.audio.start(),false);assert.equal(f.intervals.size,0);assert.deepEqual(f.ops,[]);f.audio.stop();
});
test('late resume after cancellation never starts music',async()=>{
 const f=fixture();const pending=f.audio.start();f.audio.stop();assert.equal(await pending,false);assert.equal(f.sources.length,0);
});
test('repeated starts never duplicate music or announcements',async()=>{
 const f=fixture();await Promise.all([f.audio.start(),f.audio.start()]);await f.audio.start();
 assert.equal(f.sources.length,1);assert.equal(f.intervals.size,1);f.audio.stop();f.audio.stop();assert.equal(f.ops.filter(x=>x==='close').length,1);
});
