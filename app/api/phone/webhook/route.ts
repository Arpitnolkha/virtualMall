import { phoneService } from '@/lib/phone/service';
import { body, reply } from '@/lib/server/http';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    await phoneService.webhook(url.searchParams.get('id') || '',url.searchParams.get('key') || '',await body(request));
    return reply({ok:true});
  } catch { return reply({error:'Invalid or expired callback.'},403); }
}
