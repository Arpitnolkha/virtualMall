import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './shopping-loader.mjs';
const {decide,initialFlow}=loader()('lib/shopping/flow.ts');
const selected={...initialFlow,productId:'headphones'};
test('natural Hindi phone choices including the reported transcript advance without asking again',()=>{
 const pending={...selected,handoff:'AWAITING_CALL_TYPE',language:'hi',helpReason:'वारंटी के बारे में मदद चाहिए'};
 for(const text of ['मैं फोन, फोन कॉल चाहूँगा।','मैं फोन कॉल चाहूँगा।','मैं फ़ोन कॉल चाहूंगा।','मैं फोन कॉल चाहूँगी।','मुझे फोन कॉल चाहिए।','जी, फोन कॉल कर दीजिए।','ऑडियो कॉल चाहिए।']) {
  const r=decide(pending,text);
  assert.equal(r.action?.type,'CREATE_PHONE_HANDOFF',text);
  assert.equal(r.flow.language,'hi');assert.equal(r.flow.helpReason,pending.helpReason);assert.equal(r.flow.productId,'headphones');
  assert.equal(decide(r.flow,text).action,null,'Repeated final transcript must not create another call');
 }
});
test('natural phone preference is retained before collecting a reason',()=>{
 const r=decide(selected,'मैं फोन कॉल चाहूँगा।');
 assert.equal(r.action.code,'handoffReason');assert.equal(r.flow.callType,'phone');
 const next=decide(r.flow,'वारंटी की जानकारी चाहिए');
 assert.equal(next.action.type,'CREATE_PHONE_HANDOFF');assert.equal(next.flow.language,'hi');
});
test('natural Hindi video and Hinglish phone replies choose the correct transport',()=>{
 const pending={...selected,handoff:'AWAITING_CALL_TYPE',helpReason:'Warranty help'};
 assert.equal(decide(pending,'मैं वीडियो कॉल चाहूँगी।').action.type,'CREATE_INSTANT_HANDOFF');
 for(const text of ['main phone call chahunga','mujhe phone call chahiye']) {
  const r=decide(pending,text);assert.equal(r.action.type,'CREATE_PHONE_HANDOFF');assert.equal(r.flow.language,'hinglish');
 }
});
test('Hindi declines, questions and future choices do not dial immediately',()=>{
 const pending={...selected,handoff:'AWAITING_CALL_TYPE',language:'hi',helpReason:'Warranty help'};
 for(const text of ['मुझे फोन कॉल नहीं चाहिए।','क्या यह मेरे फोन के साथ काम करेगा?','फोन या वीडियो कॉल?']) assert.ok(!decide(pending,text).action?.type.startsWith('CREATE_'),text);
 const later=decide(pending,'कल फोन कॉल चाहिए');assert.equal(later.action.type,'START_SCHEDULE_HANDOFF');
});
test('spoken human request collects reason then choice; only chosen transport is created',()=>{
 for(const [choice,type] of [['phone','CREATE_PHONE_HANDOFF'],['video','CREATE_INSTANT_HANDOFF']]) {
  const first=decide(selected,'Connect me to a human now');
  assert.equal(first.action.code,'handoffReason');
  const reason=decide(first.flow,'I need help with the warranty');
  assert.equal(reason.action.code,'callType');
  const next=decide(reason.flow,choice);
  assert.equal(next.action.type,type);assert.equal(next.flow.productId,'headphones');
  assert.equal(next.flow.helpReason,'I need help with the warranty');
  assert.equal(decide(next.flow,choice).action,null);
 }
});
test('explicit phone choice is retained while reason is collected; skip works',()=>{
 const first=decide(selected,'Call support');assert.equal(first.action.code,'handoffReason');
 assert.equal(decide(first.flow,'skip').action.type,'CREATE_PHONE_HANDOFF');
 const supplied=decide(selected,'Connect me via phone because I need sizing advice');
 assert.equal(supplied.action.type,'CREATE_PHONE_HANDOFF');assert.equal(supplied.flow.helpReason,'I need sizing advice');
});
test('now does not imply video, cancellation clears context, and later keeps scheduling',()=>{
 const first=decide(selected,'I want a call');
 assert.equal(decide(first.flow,'now').action.code,'handoffReason');
 const reason=decide(first.flow,'Warranty help');
 assert.equal(decide(reason.flow,'now').action.code,'callType');
 assert.equal(decide(reason.flow,'later').action.type,'START_SCHEDULE_HANDOFF');
 const cancelled=decide(reason.flow,'cancel');assert.equal(cancelled.flow.handoff,'NONE');assert.equal(cancelled.flow.helpReason,undefined);
 const later=decide(selected,'Schedule a call tomorrow');assert.equal(later.action.code,'handoffReason');
 const scheduled=decide(later.flow,'Product advice');assert.equal(scheduled.action.type,'START_SCHEDULE_HANDOFF');assert.equal(scheduled.action.text,'Schedule a call tomorrow');
});
test('Hindi and Hinglish reason and transport replies are retained',()=>{
 for(const [request,reason,choice,language] of [['मुझे इंसान से बात करनी है','वारंटी के बारे में मदद चाहिए','फोन','hi'],['Human agent se connect karo','Warranty mein help chahiye','video call','hinglish']]) {
  const a=decide(selected,request),b=decide(a.flow,reason),c=decide(b.flow,choice);
  assert.equal(a.action.code,'handoffReason');assert.equal(b.action.code,'callType');assert.equal(c.flow.language,language);assert.ok(c.action.type.startsWith('CREATE_'));
 }
});
test('meeting summary is bounded, validated and available to participants without raw transcript',()=>{
 const {DemoHandoffRepository,publicMeeting}=loader()('lib/handoff/repository.ts');
 const repo=new DemoHandoffRepository();const briefing={reason:'Need warranty clarification',language:'en'};
 const m=repo.create('summary-test','headphones',2,'human-help',briefing);
 assert.deepEqual(JSON.parse(JSON.stringify(publicMeeting(m).briefing)),briefing);
 assert.throws(()=>repo.create('other','headphones',1,'human-help',{reason:'x'.repeat(501),language:'en'}));
 assert.equal(publicMeeting(m).transcript,undefined);
});
test('product questions mentioning phone do not choose a transport',()=>{
 const pending=decide(decide(selected,'I need a human').flow,'Warranty advice').flow;
 assert.equal(decide(pending,'Does it work with my phone?').action,null);
 assert.equal(decide(pending,'If I choose video').action?.type,'FEEDBACK');
});
test('changing a scheduled request to now clears the old schedule and asks for transport',()=>{
 const pending=decide(decide(selected,'Schedule a call tomorrow').flow,'Warranty help').flow;
 const now=decide(pending,'Connect me to a human right now');
 assert.equal(now.action.code,'callType');assert.equal(now.flow.requestedTiming,undefined);
 assert.equal(decide(now.flow,'phone').action.type,'CREATE_PHONE_HANDOFF');
});
