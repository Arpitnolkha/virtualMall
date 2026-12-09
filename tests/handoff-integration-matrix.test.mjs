import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './shopping-loader.mjs';
// Integration from finalized transcript through controller, real route handlers,
// repository and response/navigation. Provider gateway is mocked; this is not ASR/RTC audio QA.
const env={PSTN_ENABLED:'true',AGORA_APP_ID:'a'.repeat(32),AGORA_APP_CERTIFICATE:'b'.repeat(32),AGORA_PSTN_AUTHORIZATION:'Basic test-only',VOBIZ_SIP_DOMAIN:'test.sip.vobiz.ai',VOBIZ_CALLER_ID:'+12025550101',SUPPORT_PHONE_NUMBER:'+12025550102',PSTN_PUBLIC_BASE_URL:'https://example.test'};
const cases=[
 {language:'hi',request:'मुझे इंसान से बात करनी है',reason:'वारंटी के बारे में मदद चाहिए',phone:'मुझे फोन पर बात करनी है',video:'मैं वीडियो कॉल चाहूँगी।',later:'कल १०:३० भारतीय मानक समय पर कॉल चाहिए',confirm:'हाँ'},
 {language:'hinglish',request:'Human agent se connect karo',reason:'Warranty mein help chahiye',phone:'mujhe phone pe baat karni hai',video:'mujhe video call chahiye',later:'kal 10:30 IST par call chahiye',confirm:'haan'},
 {language:'en',request:'I want to speak to a human',reason:'I need help with the warranty',phone:'I want to talk on the phone',video:'I would like a video call',later:'Tomorrow at 10:30 Indian Standard Time',confirm:'yes'},
];
class Clock extends Date {constructor(...args){super(...(args.length?args:['2026-12-09T06:00:00Z']));}static now(){return Date.parse('2026-12-09T06:00:00Z');}}
for(const c of cases) for(const mode of ['phone','video','later']) test(`${c.language}: transcript → ${mode} API → result`,async()=>{
 const requests=[],navigation=[],updates=[],storage=new Map(),gateway=[];
 const react={useCallback:f=>f,useEffect(){},useRef:v=>({current:v}),useState:v=>[typeof v==='function'?v():v,x=>updates.push(x)]};
 const mall={voice:{phase:'idle'},state:{messages:[]},disconnectVoice:async()=>navigation.push('disconnect')};
 let load;
 const fetch=async(url,options)=>{
  if(url.startsWith('https://sipcm.')) {gateway.push(JSON.parse(options.body));return Response.json({success:true,callid:'integration-call'});}
  const data=JSON.parse(options.body);requests.push({url,data});
  const path={'/api/phone':'app/api/phone/route.ts','/api/meetings':'app/api/meetings/route.ts','/api/handoff/schedule':'app/api/handoff/schedule/route.ts'}[url];
  assert.ok(path,`Unexpected endpoint ${url}`);
  return load(path).POST(new Request(`http://localhost${url}`,{...options,headers:{...options.headers,origin:'http://localhost'}}));
 };
 load=loader({react,'next/navigation':{useRouter:()=>({push:url=>navigation.push(url)})},'@/lib/mall/productContext':{useMall:()=>mall},'./CartProvider':{useCart:()=>({state:{items:[{productId:'headphones',quantity:2}]}})}},env,{Date:Clock,AbortSignal,fetch,sessionStorage:{setItem:(k,v)=>storage.set(k,v)},setInterval:()=>({unref(){}}),clearInterval(){}});
 const shop=load('lib/shopping/useShopping.ts').useShopping(()=>{});
 shop.selected('headphones');
 await shop.handle(c.request,'request');assert.equal(requests.length,0);
 await shop.handle(c.reason,'reason');assert.equal(requests.length,0);
 await shop.handle(c[mode],'choice-event');
 if(mode==='later') {
  assert.equal(requests.length,0,'No callback saved before explicit confirmation');
  assert.ok(updates.some(v=>v?.handoff==='SCHEDULE_REQUESTED'));
  await shop.handle(c.confirm,'confirm');
 }
 assert.equal(requests.length,1);const {url,data}=requests[0];
 assert.equal(data.productId,'headphones');assert.equal(data.briefing.reason,c.reason);assert.equal(data.briefing.language,c.language);
 const repository=load('lib/handoff/repository.ts').handoffRepository;
 if(mode==='phone') {
  assert.equal(url,'/api/phone');assert.equal(data.action,'create');
  assert.equal(navigation[0],'disconnect');assert.match(navigation[1],/^\/phone\//);
  const id=navigation[1].split('/').at(-1),key=storage.get(`phone:${id}`);
  const service=load('lib/phone/service.ts').phoneService;
  assert.equal(service.credentials(id,key).uid,1001);
  await service.dial(id,key);assert.equal(service.status(id,key).state,'connected');
  assert.equal(gateway.length,1);assert.equal(gateway[0].uid,'2001');
  await service.stop(id,key);assert.equal(service.status(id,key).state,'ended');
 } else if(mode==='video') {
  assert.equal(url,'/api/meetings');assert.equal(navigation[0],'disconnect');assert.match(navigation[1],/^\/meeting\//);
  const m=repository.get(navigation[1].split('/').at(-1));
  assert.equal(m.product.id,'headphones');assert.equal(m.quantity,2);assert.equal(m.briefing.reason,c.reason);
 } else {
  assert.equal(url,'/api/handoff/schedule');assert.equal(data.confirmed,true);
  assert.equal(data.date,'2026-12-10');assert.equal(data.time,'10:30');assert.equal(data.timezone,'Asia/Kolkata');
  assert.equal(repository.callbacks.size,1);assert.deepEqual(navigation,[]);
  assert.ok(updates.some(v=>v?.productName==='Headphones'&&v.date==='2026-12-10'&&v.time==='10:30'&&v.timezone==='Asia/Kolkata'),'UI receives saved confirmation details');
 }
 await shop.handle(c[mode],'choice-event');assert.equal(requests.length,1,'Duplicate final transcript is ignored');
});
