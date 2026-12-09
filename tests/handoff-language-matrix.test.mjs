import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './shopping-loader.mjs';
const {decide,initialFlow}=loader()('lib/shopping/flow.ts');
const selected={...initialFlow,productId:'headphones'};
const pending={...selected,handoff:'AWAITING_CALL_TYPE',helpReason:'Warranty help',language:'hi'};
const phoneRequests=[
 'मुझे फोन पर बात करनी है','मैं फ़ोन पर बात करना चाहता हूँ','मैं फोन पर बात करना चाहती हूँ',
 'क्या मैं फोन पर बात कर सकता हूँ?','क्या आप मुझे फोन पर जोड़ सकती हैं?',
 'मुझे हिंदी में फोन पर बात करनी है','कृपया फोन कॉल पर कनेक्ट कर दीजिए',
 'मैं फोन, फोन कॉल चाहूँगा।','मुझे ऑडियो कॉल चाहिए',
 'mujhe phone par baat karni hai','main phone pe baat karna chahta hoon',
 'phone par connect kar do','I want to talk on phone in Hindi',
 'Can I speak on the phone?','Could you connect me by telephone?',
 'I would like a voice call','I prefer to speak over the phone',
];
for(const text of phoneRequests) test(`phone request: ${text}`,()=>{
 const r=decide(pending,text);assert.equal(r.action?.type,'CREATE_PHONE_HANDOFF');
 assert.equal(r.flow.productId,'headphones');assert.equal(r.flow.helpReason,'Warranty help');
 const first=decide(selected,text);assert.equal(first.action?.code,'handoffReason');assert.equal(first.flow.callType,'phone');
 assert.equal(decide(first.flow,'skip').action?.type,'CREATE_PHONE_HANDOFF');
});
for(const [text,action] of [
 ['वीडियो नहीं, फोन कॉल चाहिए','CREATE_PHONE_HANDOFF'],
 ['फोन नहीं, वीडियो कॉल चाहिए','CREATE_INSTANT_HANDOFF'],
 ['Not video, phone please','CREATE_PHONE_HANDOFF'],
 ['phone nahi video chahiye','CREATE_INSTANT_HANDOFF'],
 ["I don't want a phone call, I want video",'CREATE_INSTANT_HANDOFF'],
]) test(`transport correction: ${text}`,()=>assert.equal(decide(pending,text).action?.type,action));
for(const text of [
 'मुझे कल फोन पर बात करनी है','फोन पर बात करनी है लेकिन अभी नहीं',
 'I want to talk on the phone tomorrow','phone pe baat karni hai kal',
 'I want a phone call at 10:30','मुझे फोन पर ५ बजे बात करनी है',
]) test(`future request must not dial: ${text}`,()=>{
 const r=decide(pending,text);assert.equal(r.action?.type,'START_SCHEDULE_HANDOFF');
 assert.equal(r.flow.callType,'phone');
});
for(const text of [
 'मुझे फोन पर बात नहीं करनी है','फोन पर मत जोड़िए',
 'फोन या वीडियो कॉल?','I want phone or video',
 'क्या ये हेडफोन फोन पर बात करने के लिए हैं?',
 'Does it work with my phone?','Can I use it for phone calls?',
 'What is the difference between phone and video?',
 'I want headphones for phone calls','I want to buy a phone','I need a new phone',
 'मुझे फोन खरीदना है',
]) test(`no unintended call: ${text}`,()=>assert.ok(!decide(pending,text).action?.type.startsWith('CREATE_')));
test('explicit now replaces a previous schedule while retaining the phone preference',()=>{
 const previous={...pending,handoff:'SCHEDULE_REQUESTED',requestedTiming:'tomorrow'};
 for(const text of ['मुझे अभी फोन पर बात करनी है','बाद में नहीं, अभी फोन पर बात करनी है','Not later, I want to talk on phone now']) {
  const r=decide(previous,text);assert.equal(r.action?.type,'CREATE_PHONE_HANDOFF',text);assert.equal(r.flow.requestedTiming,undefined);
 }
});
test('Hindi reason is captured without asking for it again',()=>{
 const r=decide(selected,'मुझे फोन पर बात करनी है क्योंकि वारंटी की जानकारी चाहिए');
 assert.equal(r.action?.type,'CREATE_PHONE_HANDOFF');assert.equal(r.flow.helpReason,'वारंटी की जानकारी चाहिए');
});
test('a phone mentioned in the support reason does not select phone transport',()=>{
 const r=decide(selected,'I need a human because my phone does not work with these headphones');
 assert.equal(r.action?.code,'callType');assert.equal(r.flow.callType,undefined);
});
test('a Hindi refusal is never stored as a reason that triggers a call',()=>{
 const first=decide(selected,'मुझे फोन पर बात करनी है');
 for(const text of ['नहीं','no thanks','nahi','रहने दीजिए']) {
  const r=decide(first.flow,text);assert.equal(r.action?.code,'cancel');assert.equal(r.flow.handoff,'NONE');assert.equal(r.flow.callType,undefined);
 }
 assert.equal(decide(first.flow,'छोड़ दीजिए।').action?.type,'CREATE_PHONE_HANDOFF');
});
test('headphones in a Hindi reason are not mistaken for a phone transport choice',()=>{
 const first=decide(selected,'Call support');
 const r=decide(first.flow,'हेडफोन की वारंटी के बारे में जानकारी चाहिए');
 assert.equal(r.action?.type,'CREATE_PHONE_HANDOFF');assert.equal(r.flow.helpReason,'हेडफोन की वारंटी के बारे में जानकारी चाहिए');
});
