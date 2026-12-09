import { body, reply, sameOrigin } from '@/lib/server/http';
import { phoneService } from '@/lib/phone/service';
export const runtime = 'nodejs';
export const maxDuration = 180;
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const d = await body(request);
    if (d.action === 'create') return reply(phoneService.create(d.productId,d.briefing));
    if (typeof d.id !== 'string' || typeof d.key !== 'string') return reply({error:'Invalid phone session.'},400);
    switch (d.action) {
      case 'briefing': { const audio = await phoneService.audio(d.id,d.key); return new Response(new Uint8Array(audio),{headers:{'Content-Type':'audio/mpeg','Cache-Control':'no-store'}}); }
      case 'join': return reply(phoneService.credentials(d.id,d.key));
      case 'status': return reply(phoneService.status(d.id,d.key));
      case 'dial': await phoneService.dial(d.id,d.key); return reply(phoneService.status(d.id,d.key));
      case 'end': await phoneService.stop(d.id,d.key); return reply(phoneService.status(d.id,d.key));
      default: return reply({error:'Invalid action.'},400);
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : '';
    // Provider payloads/credentials are never returned to the browser.
    const safe = /^(Phone support|Phone session|This phone|Support is|Invalid product|Phone numbers|Support destination|Use a SIP|Invalid SIP|Invalid PSTN|PSTN_PUBLIC|Call duration)/.test(message);
    return reply({error: safe ? message : 'Phone support could not complete this request. Please try again.'},503);
  }
}
