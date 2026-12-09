import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loader } from './shopping-loader.mjs';
const env = {PSTN_ENABLED:'true',AGORA_APP_ID:'a'.repeat(32),AGORA_APP_CERTIFICATE:'b'.repeat(32),AGORA_PSTN_AUTHORIZATION:'Basic test-only',VOBIZ_SIP_DOMAIN:'test.sip.vobiz.ai',VOBIZ_SIP_USERNAME:'test',VOBIZ_SIP_PASSWORD:'secret',VOBIZ_CALLER_ID:'+12025550101',SUPPORT_PHONE_NUMBER:'+12025550102',PSTN_PUBLIC_BASE_URL:'https://example.test'};
function setup(fetch, globals = {}) {
 const load = loader({},env,{fetch,AbortSignal,setInterval:()=>({unref(){}}),clearInterval(){},...globals});
 return new (load('lib/phone/service.ts').PhoneService)();
}
test('duplicate dial waits for the original gateway outcome',async()=>{
 let finish, requests=0, duplicateFinished=false;
 const s=setup(async()=>{requests++;return new Promise(r=>finish=r);});
 const c=s.create(null), first=s.dial(c.id,c.key);
 const second=s.dial(c.id,c.key).then(()=>{duplicateFinished=true;});
 await Promise.resolve();assert.equal(duplicateFinished,false);assert.equal(requests,1);
 finish(Response.json({success:true,callid:'shared'}));await Promise.all([first,second]);
 assert.equal(s.status(c.id,c.key).state,'connected');
});
test('failed outbound response ends a call already identified by its callback',async()=>{
 let outbound,finish;const actions=[];
 const s=setup(async(_u,init)=>{const p=JSON.parse(init.body);actions.push(p.action);if(p.action==='outbound'){outbound=p;return new Promise(r=>finish=r);}return Response.json({success:true});});
 const c=s.create(null), pending=s.dial(c.id,c.key);
 await s.webhook(c.id,new URL(outbound.webhook_url).searchParams.get('key'),{event:'call_answered',callid:'real-call',appid:env.AGORA_APP_ID,channel:outbound.channel,uid:'2001'});
 finish(Response.json({success:false}));await pending;
 assert.deepEqual(actions,['outbound','endcall']);assert.equal(s.status(c.id,c.key).state,'ended');
});
test('SDK stop errors do not prevent closing devices and leaving RTC',async()=>{
 const ops=[];const mic={stop(){throw Error('Already stopped');},close(){ops.push('close');}};
 const client={remoteUsers:[],on(){},join:async()=>{},publish:async()=>{},removeAllListeners(){throw Error('SDK cleanup');},leave:async()=>{ops.push('leave');}};
 const sdk={setLogLevel(){},disableLogUpload(){},createClient:()=>client,createMicrophoneAudioTrack:async()=>mic};
 const {PhoneSession}=loader({'@/lib/agora/rtcSession':{}})('lib/phone/session.ts');
 const session=new PhoneSession(()=>{},()=>{},async()=>({default:sdk}));
 await session.join({appId:'app',channel:'c',uid:1001,token:'t'});
 await Promise.all([session.dispose(),session.dispose()]);assert.deepEqual(ops,['close','leave']);
});
test('phone config stays disabled until explicitly enabled; rejects serverless and malformed routes',()=>{
 for (const bad of [{PSTN_ENABLED:'false'},{VERCEL:'1'},{SUPPORT_PHONE_NUMBER:env.VOBIZ_CALLER_ID},{VOBIZ_SIP_PASSWORD:'unsafe;extra=1'},{PSTN_PUBLIC_BASE_URL:'http://localhost'}]) {
  assert.throws(()=>loader({},{...env,...bad})('lib/phone/config.ts').phoneConfig());
 }
});
test('phone phrases select PSTN; future and generic meeting requests keep their flow',()=>{
 const {decideIntent:decide,initialFlow}=loader()('lib/shopping/flow.ts');
 for (const text of ['Connect me via phone','Call support','phone support']) assert.equal(decide(initialFlow,text).action.type,'CREATE_PHONE_HANDOFF');
 assert.notEqual(decide(initialFlow,"Don't connect me via phone").action?.type,'CREATE_PHONE_HANDOFF');
 assert.equal(decide(initialFlow,'Schedule a phone call tomorrow').action.type,'START_SCHEDULE_HANDOFF');
 assert.equal(decide(initialFlow,'Connect me to a human now').action.type,'CREATE_INSTANT_HANDOFF');
 assert.equal(decide(initialFlow,'I want a call').action.type,'OFFER_HUMAN_HANDOFF');
});
test('outbound uses fixed destination, matching channel, separate UID; duplicate dial is suppressed',async()=>{
 const requests=[];
 const s=setup(async(url,init)=>{requests.push({url,...init,body:JSON.parse(init.body)});return Response.json({success:true,callid:'test-call'});});
 const c=s.create('headphones'), rtc=s.credentials(c.id,c.key);
 assert.equal(rtc.uid,1001); assert.ok(rtc.token);
 assert.throws(()=>s.credentials(c.id,'wrong'));
 await Promise.all([s.dial(c.id,c.key),s.dial(c.id,c.key)]);
 assert.equal(requests.length,1);
 const r=requests[0]; assert.equal(r.headers.Authorization,env.AGORA_PSTN_AUTHORIZATION);assert.equal(r.body.uid,'2001');assert.equal(r.body.channel,rtc.channel);assert.equal(r.body.to,env.SUPPORT_PHONE_NUMBER);assert.equal(r.body.prompt,'false');
 assert.equal(s.status(c.id,c.key).state,'connected');
 assert.ok(!JSON.stringify(s.status(c.id,c.key)).includes('secret'));
 await s.stop(c.id,c.key); assert.equal(requests[1].body.action,'endcall');assert.equal(s.status(c.id,c.key).state,'ended');
});
test('cancellation while dial pending ends late successful call instead of connecting',async()=>{
 let resolve;const requests=[];
 const s=setup(async(_url,init)=>{const p=JSON.parse(init.body);requests.push(p);if(p.action==='outbound')return new Promise(r=>resolve=r);return Response.json({success:true});});
 const c=s.create(null);const dialing=s.dial(c.id,c.key);
 await s.stop(c.id,c.key);assert.equal(s.status(c.id,c.key).state,'ending');
 assert.throws(()=>s.create(null));
 resolve(Response.json({success:true,callid:'late'}));await dialing;
 assert.equal(requests[1].action,'endcall');assert.equal(s.status(c.id,c.key).state,'ended');
});
test('webhook rejects wrong secret/context; old events never resurrect a hung-up call',async()=>{
 let outbound;
 const s=setup(async(_u,init)=>{outbound=JSON.parse(init.body);return Response.json({success:true,callid:'x'});});
 const c=s.create(null);await s.dial(c.id,c.key);const url=new URL(outbound.webhook_url);
 const event={event:'call_hangup',callid:'x',appid:env.AGORA_APP_ID,channel:outbound.channel,uid:'2001'};
 await assert.rejects(s.webhook(c.id,'wrong',event));
 await assert.rejects(s.webhook(c.id,url.searchParams.get('key'),{...event,channel:'other'}));
 await s.webhook(c.id,url.searchParams.get('key'),event);
 await s.webhook(c.id,url.searchParams.get('key'),{...event,event:'agora_bridge_start'});
 assert.equal(s.status(c.id,c.key).state,'ended');
});
test('HTTP 200 success:false is a failed phone call, not connected',async()=>{
 const s=setup(async()=>Response.json({success:false,reason:'Busy'}));const c=s.create(null);await s.dial(c.id,c.key);assert.equal(s.status(c.id,c.key).state,'failed');
 await s.stop(c.id,c.key);assert.equal(s.status(c.id,c.key).state,'failed');
});
test('verified remote hang-up wins over an in-flight endcall HTTP failure',async()=>{
 let outbound,finish;
 const s=setup(async(_u,init)=>{const p=JSON.parse(init.body);if(p.action==='outbound'){outbound=p;return Response.json({success:true,callid:'x'});}return new Promise(resolve=>finish=resolve);});
 const c=s.create(null);await s.dial(c.id,c.key);
 const stopping=s.stop(c.id,c.key);
 await s.webhook(c.id,new URL(outbound.webhook_url).searchParams.get('key'),{event:'call_hangup',callid:'x',appid:env.AGORA_APP_ID,channel:outbound.channel,uid:'2001',hangup_cause:'NORMAL_CLEARING'});
 finish(new Response('',{status:404}));await stopping;
 assert.equal(s.status(c.id,c.key).state,'ended');
});
test('audio session joins/publishes microphone only and closes it before leaving',async()=>{
 const events={},ops=[];
 const client={remoteUsers:[],on:(n,f)=>events[n]=f,join:async(...a)=>ops.push(['join',...a]),publish:async()=>ops.push('publish'),subscribe:async()=>ops.push('subscribe'),leave:async()=>ops.push('leave'),removeAllListeners:()=>{}};
 const mic={stop:()=>ops.push('stop'),close:()=>ops.push('close'),setEnabled:async()=>{}};
 const sdk={setLogLevel(){},disableLogUpload(){},createClient:()=>client,createMicrophoneAudioTrack:async()=>mic};
 const {PhoneSession}=loader({'@/lib/agora/rtcSession':{}})('lib/phone/session.ts');
 let heard=false;const session=new PhoneSession(()=>heard=true,()=>{},async()=>({default:sdk}));
 await session.join({appId:'app',channel:'phone-test',uid:1001,token:'token',expiresAt:Date.now()+1000});
 assert.deepEqual(ops[0],['join','app','phone-test','token',1001]);
 await events['user-published']({uid:2001,audioTrack:{play(){}}},'audio');assert.equal(heard,true);
 await session.dispose();assert.ok(ops.indexOf('close')<ops.indexOf('leave'));
});
test('private briefing is published without local playback or customer microphone until complete',async()=>{
 const events={},source={},ops=[];
 const mic={stop(){},close(){},setEnabled:async()=>{}};
 const track={on:(n,f)=>source[n]=f,removeAllListeners(){},startProcessAudioBuffer(){ops.push('start');source['source-state-change']('playing');source['source-state-change']('stopped');},stopProcessAudioBuffer(){},close(){},play(){throw new Error('Briefing must not play locally');}};
 const client={remoteUsers:[],on:(n,f)=>events[n]=f,join:async()=>{},publish:async(t)=>ops.push(t===mic?'mic':'briefing'),unpublish:async()=>ops.push('unpublish'),subscribe:async()=>{},leave:async()=>{},removeAllListeners(){}};
 const sdk={setLogLevel(){},disableLogUpload(){},createClient:()=>client,createMicrophoneAudioTrack:async()=>mic,createBufferSourceAudioTrack:async()=>track};
 const {PhoneSession}=loader({'@/lib/agora/rtcSession':{}},{},{setTimeout,clearTimeout})('lib/phone/session.ts');
 const session=new PhoneSession(()=>ops.push('ready'),()=>{},async()=>({default:sdk}),()=>ops.push('stop-waiting'));
 await session.join({appId:'app',channel:'phone-test',uid:1001,token:'token'},{});
 assert.equal(ops.includes('mic'),false);
 await events['user-published']({uid:2001,audioTrack:{play(){ops.push('remote-play');}}},'audio');
 assert.equal(ops.includes('remote-play'),false);
 await session.brief();
 assert.deepEqual(ops,['briefing','start','unpublish','stop-waiting','mic','ready']);
 await session.dispose();
});
test('ending during the briefing never opens the customer microphone',async()=>{
 const source={},ops=[];
 const mic={stop(){},close(){}};
 const track={on:(n,f)=>source[n]=f,removeAllListeners(){},startProcessAudioBuffer(){source['source-state-change']('playing');},stopProcessAudioBuffer(){},close(){}};
 const client={remoteUsers:[],on(){},join:async()=>{},publish:async(t)=>ops.push(t===mic?'mic':'briefing'),unpublish:async()=>{},leave:async()=>{},removeAllListeners(){}};
 const sdk={setLogLevel(){},disableLogUpload(){},createClient:()=>client,createMicrophoneAudioTrack:async()=>mic,createBufferSourceAudioTrack:async()=>track};
 const {PhoneSession}=loader({'@/lib/agora/rtcSession':{}},{},{setTimeout,clearTimeout})('lib/phone/session.ts');
 const session=new PhoneSession(()=>{},()=>{},async()=>({default:sdk}));
 await session.join({appId:'app',channel:'phone-test',uid:1001,token:'token'},{});
 const briefing=session.brief();
 await Promise.resolve();await session.dispose();
 await assert.rejects(briefing);assert.equal(ops.includes('mic'),false);
});
test('an abandoned reservation cannot be revived after another customer reserves support',async()=>{
 let now=Date.now();class Clock extends Date {static now(){return now;}}
 const s=setup(async()=>{throw new Error('Must not dial');},{Date:Clock});
 const old=s.create(null);now+=61000;const current=s.create(null);
 assert.throws(()=>s.credentials(old.id,old.key),/ended/);
 await assert.rejects(s.dial(old.id,old.key),/ended/);
 assert.equal(s.status(old.id,old.key).state,'ended');
 assert.equal(s.status(current.id,current.key).state,'ready');
});
test('briefing publish failure releases microphone and RTC exactly once',async()=>{
 let closed=0,left=0;const mic={stop(){},close(){closed++;}};
 const track={stopProcessAudioBuffer(){},close(){},removeAllListeners(){}};
 const client={remoteUsers:[],on(){},join:async()=>{},publish:async()=>{throw new Error('Publish failed');},leave:async()=>{left++;},removeAllListeners(){}};
 const sdk={setLogLevel(){},disableLogUpload(){},createClient:()=>client,createMicrophoneAudioTrack:async()=>mic,createBufferSourceAudioTrack:async()=>track};
 const {PhoneSession}=loader({'@/lib/agora/rtcSession':{}})('lib/phone/session.ts');
 const session=new PhoneSession(()=>{},()=>{},async()=>({default:sdk}));
 await session.join({appId:'app',channel:'phone-test',uid:1001,token:'token'},{});
 await assert.rejects(session.brief(),/Publish failed/);
 await Promise.all([session.dispose(),session.dispose()]);
 assert.equal(closed,1);assert.equal(left,1);
});
