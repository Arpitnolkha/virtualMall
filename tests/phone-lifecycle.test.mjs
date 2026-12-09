import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './shopping-loader.mjs';
const tick=()=>new Promise(r=>setImmediate(r));
test('pagehide sends server hang-up without waiting for a stalled RTC leave',async()=>{
 const effects=[],timers=[],requests=[],listeners={};let finishLeave;
 const leaving=new Promise(r=>finishLeave=r);
 const react={useRef:v=>({current:v}),useState:v=>[v,()=>{}],useEffect:f=>effects.push(f)};
 const jsx=(_type,props)=>props;
 class PhoneSession {async join(){} dispose(){return leaving;} }
 const load=loader({react,'react/jsx-runtime':{jsx,jsxs:jsx},'next/link':()=>{},'@/lib/phone/session':{PhoneSession},'@/lib/mall/showroomSections':{sections:[]}}, {}, {
  AbortSignal,File,window:{addEventListener:(n,f)=>listeners[n]=f,removeEventListener(){}},sessionStorage:{getItem:()=> 'key'},
  setTimeout:f=>{timers.push(f);return 1;},clearTimeout(){},setInterval:()=>1,clearInterval(){},
  fetch:async(_url,options)=>{const action=JSON.parse(options.body).action;requests.push(action);if(action==='briefing')return new Response('audio');if(action==='dial')return new Promise(()=>{});return Response.json({state:action==='end'?'ended':'ready'});}
 });
 load('components/phone/PhoneRoom.tsx').default({id:'call'});const cleanup=effects[0]();timers[0]();await tick();
 assert.ok(requests.includes('dial'));
 listeners.pagehide();await tick();assert.equal(requests.at(-1),'end');
 finishLeave();cleanup();
});
function fixture() {
 const buttons=[],effects=[],requests=[],timers=[],states=[];let finishAudio;
 const pending=new Promise(r=>finishAudio=r);
 const react={useRef:v=>({current:v}),useState:v=>[v,x=>states.push(x)],useEffect:f=>effects.push(f)};
 const jsx=(type,props)=>{if(type==='button')buttons.push(props);return props;};
 class PhoneSession {async join(){throw new Error('Devices should not start after cancellation');} async dispose(){}}
 const load=loader({react,'react/jsx-runtime':{jsx,jsxs:jsx},'next/link':()=>{},'@/lib/phone/session':{PhoneSession},'@/lib/mall/showroomSections':{sections:[]}}, {}, {
  AbortSignal,File,window:{addEventListener(){},removeEventListener(){}},sessionStorage:{getItem:()=> 'test-key'},
  setTimeout:f=>{timers.push(f);return timers.length;},clearTimeout(){},setInterval:()=>1,clearInterval(){},
  fetch:async(_url,options)=>{const action=JSON.parse(options.body).action;requests.push(action);if(action==='briefing')return pending;return Response.json({state:action === 'status' ? 'ready' : 'ended'});}
 });
 load('components/phone/PhoneRoom.tsx').default({id:'phone-test'});
 const cleanup=effects[0]();
 return {requests,states,cleanup,start:()=>timers[0](),end:buttons.find(b=>b.children==='End call').onClick,finish:()=>finishAudio(new Response('audio',{headers:{'Content-Type':'audio/mpeg'}}))};
}
test('End while briefing generation is pending prevents RTC join and paid dialing',async()=>{
 const f=fixture();f.start();await tick();assert.ok(f.requests.includes('briefing'),JSON.stringify(f.states));f.end();await tick();f.finish();await tick();
 assert.deepEqual(f.requests,['status','briefing','end']);assert.equal(f.states.at(-1),'ended');f.cleanup();
});
test('navigating away during preparation releases the reservation without activating devices',async()=>{
 const f=fixture();f.start();await tick();f.cleanup();await tick();f.finish();await tick();
 assert.deepEqual(f.requests,['status','briefing','end']);
});
test('discarded StrictMode startup makes no requests',async()=>{
 const f=fixture();f.cleanup();f.start();await tick();assert.deepEqual(f.requests,[]);
});
