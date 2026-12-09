'use client';
import { useEffect, useRef } from 'react';
import { products } from '@/lib/mall/products';
import type { ShoppingController } from '@/lib/shopping/useShopping';
export default function ShoppingControls({ shop }: {
    shop: ShoppingController;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const scheduling = shop.flow.handoff === 'SCHEDULE_REQUESTED';
    const saved = shop.flow.handoff === 'SCHEDULED' && Boolean(shop.callback);
    useEffect(() => {
        const node = dialog.current;
        if (scheduling && node && !node.open) node.showModal();
        return () => { if (node?.open) node.close(); };
    }, [scheduling]);
    const controlText = (en: string, hi: string, hinglish: string) => shop.flow.language === 'hi' ? hi : shop.flow.language === 'hinglish' ? hinglish : en;
    const handoff = ['AWAITING_TIMING_CHOICE', 'AWAITING_CALL_TYPE', 'FAILED'].includes(shop.flow.handoff);
    return <section className="shopping-controls" aria-label="Shopping assistance">
  {shop.notice && <p role="status">{shop.notice}</p>}
  {shop.error && <p role="alert">{shop.error}</p>}
  {shop.flow.handoff === 'NONE' && shop.flow.phase === 'PRODUCT_EXPLORATION' && <div className="shopping-actions"><button onClick={() => void shop.handle('Add this to my cart')}>Add to cart</button><button onClick={() => void shop.handle(controlText('I need a human','मुझे इंसान से बात करनी है','Human agent se connect karo'))}>Human help</button><button disabled={shop.busy} onClick={() => void shop.handle(controlText('Connect me via phone','मुझे फोन पर बात करनी है','mujhe phone par baat karni hai'))}>Call support</button><button onClick={() => void shop.handle(controlText('Schedule a call later','बाद में कॉल चाहिए','baad mein call chahiye'))}>Schedule a call</button></div>}
  {shop.flow.phase === 'AWAITING_QUANTITY' && <form onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); void shop.handle(String(data.get('quantity'))); }}><label>Quantity <input name="quantity" type="number" min="1" max="99" step="1" required defaultValue="1"/></label><button>Add to cart</button></form>}
  {shop.flow.phase === 'AWAITING_NEXT_ACTION' && <div className="shopping-actions"><button onClick={() => void shop.handle('checkout')}>Checkout</button><button onClick={() => void shop.handle('continue exploring')}>Continue exploring</button></div>}
  {shop.flow.handoff === 'AWAITING_REASON' && <form onSubmit={e => { e.preventDefault(); const value = String(new FormData(e.currentTarget).get('reason') || ''); if (value.trim()) void shop.handle(value); }}><label>Reason for human assistance<input name="reason" required maxLength={500} placeholder="For example, help choosing the right size" /></label><button disabled={shop.busy}>Continue</button><button type="button" onClick={() => void shop.handle('skip')}>Skip reason</button><small>We’ll share this reason and selected product with the representative.</small></form>}
  {handoff && <div className="shopping-actions"><button disabled={shop.busy} onClick={() => void shop.handle(controlText('Video call now','मुझे अभी वीडियो कॉल चाहिए','mujhe abhi video call chahiye'))}>Join virtual meeting</button><button disabled={shop.busy} onClick={() => void shop.handle(controlText('Connect me via phone','मुझे फोन पर बात करनी है','mujhe phone par baat karni hai'))}>Call support</button><button onClick={() => void shop.handle(controlText('Schedule a call with a human later','बाद में कॉल चाहिए','baad mein call chahiye'))}>Schedule for later</button></div>}
  {shop.flow.handoff === 'CONNECTING' && <p role="status">{shop.meeting ? 'Waiting room ready' : 'Preparing your connection…'}</p>}
  {shop.meeting && <button onClick={() => void shop.joinMeeting()}>Join waiting room</button>}
  {scheduling && <dialog ref={dialog} className="schedule-confirm-dialog" aria-labelledby="schedule-confirm-title" onCancel={e => { e.preventDefault(); if (!shop.busy) shop.cancel(); }}>
    <h2 id="schedule-confirm-title">Confirm your callback request</h2>
    <p>Review the time you shared before saving.</p>
    <p><strong>Product:</strong> {products.find(p => p.id === shop.flow.productId)?.name ?? 'General showroom assistance'}</p>
    {shop.error && <p role="alert">{shop.error}</p>}
    <form onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); void shop.schedule({date:String(data.get('date') || ''),time:String(data.get('time') || ''),timezone:String(data.get('timezone') || '')}); }}>
    <label>Date<input disabled={shop.busy} name="date" aria-label="Callback date" type="date" required value={shop.draft.date} onChange={e => shop.editDraft({ date: e.target.value })}/></label>
    <label>Time<input disabled={shop.busy} name="time" aria-label="Callback time" type="time" required value={shop.draft.time} onChange={e => shop.editDraft({ time: e.target.value })}/></label>
    <label>Timezone<input disabled={shop.busy} name="timezone" aria-label="Callback timezone" required value={shop.draft.timezone} onChange={e => shop.editDraft({ timezone: e.target.value })}/></label>
    <small>Demo request only. No calendar booking or automatic callback delivery.</small>
    <button disabled={shop.busy}>{shop.busy ? 'Saving…' : 'Okay, confirm'}</button>
    <button type="button" disabled={shop.busy} onClick={shop.cancel}>Cancel</button>
  </form></dialog>}
  {saved && shop.callback && <section className="callback-confirmation" role="status" aria-label="Saved demo callback request">
    <h3>Demo callback request saved</h3>
    <p>Demo request—not a confirmed appointment.</p>
    <dl>
      <div><dt>Date</dt><dd>{shop.callback.date}</dd></div>
      <div><dt>Time</dt><dd>{shop.callback.time}</dd></div>
      <div><dt>Timezone</dt><dd>{shop.callback.timezone}</dd></div>
      <div><dt>Product</dt><dd>{shop.callback.productName ?? 'General showroom assistance'}</dd></div>
    </dl>
    <small>No automatic call, reminder or calendar booking. This demo request is lost if the server restarts.</small>
    <button onClick={shop.explore}>Continue exploring</button>
  </section>}
  {(shop.flow.handoff !== 'NONE' && shop.flow.handoff !== 'SCHEDULED' || shop.flow.phase === 'AWAITING_QUANTITY') && <button disabled={shop.busy} onClick={shop.cancel}>Cancel request</button>}
 </section>;
}
