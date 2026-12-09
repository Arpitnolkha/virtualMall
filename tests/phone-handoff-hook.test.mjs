import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './shopping-loader.mjs';
test('Hindi multi-turn choice creates one phone handoff with the selected product and reason',async()=>{
 const requests=[],routes=[];
 const react={useCallback:f=>f,useEffect(){},useRef:v=>({current:v}),useState:v=>[typeof v==='function'?v():v,()=>{}]};
 const mall={voice:{phase:'idle'},state:{messages:[]},disconnectVoice:async()=>{}};
 const load=loader({react,'next/navigation':{useRouter:()=>({push:url=>routes.push(url)})},'@/lib/mall/productContext':{useMall:()=>mall},'./CartProvider':{useCart:()=>({state:{items:[]}})}}, {}, {
  sessionStorage:{setItem(){}},fetch:async(_url,options)=>{requests.push(JSON.parse(options.body));return Response.json({id:'hindi-call',key:'test-key'});}
 });
 const shop=load('lib/shopping/useShopping.ts').useShopping(()=>{});
 shop.selected('headphones');
 await shop.handle('मुझे इंसान से बात करनी है');
 await shop.handle('वारंटी के बारे में मदद चाहिए');
 await shop.handle('मैं फोन, फोन कॉल चाहूँगा।');
 await shop.handle('मैं फोन कॉल चाहूँगा।');
 assert.equal(requests.length,1);assert.equal(requests[0].action,'create');assert.equal(requests[0].productId,'headphones');
 assert.equal(requests[0].briefing.language,'hi');assert.equal(requests[0].briefing.reason,'वारंटी के बारे में मदद चाहिए');
 assert.deepEqual(routes,['/phone/hindi-call']);
});
test('cancel during Maya disconnect prevents delayed video-meeting navigation',async()=>{
 const routes=[];let finish;
 const react={useCallback:f=>f,useEffect(){},useRef:v=>({current:v}),useState:v=>[typeof v==='function'?v():v,()=>{}]};
 const mall={voice:{phase:'idle'},state:{messages:[]},disconnectVoice:()=>new Promise(r=>finish=r)};
 const load=loader({react,'next/navigation':{useRouter:()=>({push:url=>routes.push(url)})},'@/lib/mall/productContext':{useMall:()=>mall},'./CartProvider':{useCart:()=>({state:{items:[]}})}}, {}, {
  AbortSignal,fetch:async()=>Response.json({id:'meeting',joinUrl:'/meeting/test'})
 });
 const shop=load('lib/shopping/useShopping.ts').useShopping(()=>{});
 const pending=shop.handle('Connect me on a video call right now because I need warranty advice');
 await new Promise(r=>setImmediate(r));assert.equal(typeof finish,'function');
 shop.cancel();finish();await pending;assert.deepEqual(routes,[]);
});
test('unmount during phone reservation cancels it without disconnecting or navigating',async()=>{
 const effects=[],requests=[],events=[];let finish;
 const react={useCallback:f=>f,useEffect:f=>effects.push(f),useRef:v=>({current:v}),useState:v=>[typeof v==='function'?v():v,()=>{}]};
 const mall={voice:{phase:'idle'},state:{messages:[]},disconnectVoice:async()=>events.push('disconnect')};
 const load=loader({react,'next/navigation':{useRouter:()=>({push:url=>events.push(url)})},'@/lib/mall/productContext':{useMall:()=>mall},'./CartProvider':{useCart:()=>({state:{items:[]}})}}, {}, {
  sessionStorage:{setItem(){}},fetch:async(_url,options)=>{const d=JSON.parse(options.body);requests.push(d.action);if(d.action==='create')return new Promise(r=>finish=r);return Response.json({});}
 });
 const shop=load('lib/shopping/useShopping.ts').useShopping(()=>{});
 const cleanups=effects.map(f=>f()).filter(f=>typeof f==='function');
 const pending=shop.handle('Connect me via phone because I need warranty advice');
 cleanups.forEach(f=>f());finish(Response.json({id:'phone',key:'key'}));await pending;
 assert.deepEqual(requests,['create','end']);assert.deepEqual(events,[]);
});
test('failed spoken transfer announcement still disconnects Maya and routes to phone handoff',async()=>{
 const requests=[],events=[];
 const react={useCallback:f=>f,useEffect(){},useRef:v=>({current:v}),useState:v=>[typeof v==='function'?v():v,()=>{}]};
 const mall={voice:{phase:'ready'},state:{messages:[]},shoppingFeedback:async()=>{throw Error('Speech unavailable');},disconnectVoice:async()=>events.push('disconnect')};
 const load=loader({react,'next/navigation':{useRouter:()=>({push:url=>events.push(url)})},'@/lib/mall/productContext':{useMall:()=>mall},'./CartProvider':{useCart:()=>({state:{items:[]}})}}, {}, {
  sessionStorage:{setItem(){}},fetch:async(_url,options)=>{requests.push(JSON.parse(options.body));return Response.json({id:'test-phone',key:'test-key'});}
 });
 const shop=load('lib/shopping/useShopping.ts').useShopping(()=>{});
 shop.selected('headphones');await shop.handle('Connect me via phone because I need warranty advice');
 assert.equal(requests.length,1);assert.equal(requests[0].action,'create');
 assert.deepEqual(events,['disconnect','/phone/test-phone']);
});
