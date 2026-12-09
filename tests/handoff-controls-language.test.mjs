import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loader} from './shopping-loader.mjs';
for(const language of ['en','hi','hinglish']) for(const [label,type] of [
 ['Join virtual meeting','CREATE_INSTANT_HANDOFF'],['Call support','CREATE_PHONE_HANDOFF'],['Schedule for later','START_SCHEDULE_HANDOFF']
]) test(`${language} ${label} button preserves conversation language`,()=>{
 const buttons=[];let text;
 const jsx=(type,props)=>{if(type==='button')buttons.push(props);return props;};
 const load=loader({react:{useRef:()=>({current:null}),useEffect(){}},'react/jsx-runtime':{jsx,jsxs:jsx}});
 const {decide,initialFlow}=load('lib/shopping/flow.ts');
 const flow={...initialFlow,language,handoff:'AWAITING_CALL_TYPE',productId:'headphones',helpReason:'Warranty help'};
 load('components/shopping/ShoppingControls.tsx').default({shop:{flow,handle:value=>text=value}});
 buttons.find(b=>b.children===label).onClick();
 const r=decide(flow,text);assert.equal(r.action.type,type);assert.equal(r.flow.language,language);assert.equal(r.flow.helpReason,'Warranty help');
});
