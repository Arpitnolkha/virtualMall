import 'server-only';
/** Generate only the server-built handoff note; never accept arbitrary TTS text. */
export async function briefingAudio(text: string): Promise<Uint8Array> {
  const apiKey = process.env.MURF_API_KEY?.trim(), voiceId = process.env.MURF_VOICE_ID?.trim();
  if (!apiKey || !voiceId) throw new Error('Phone support briefing is not configured.');
  const response = await fetch('https://global.api.murf.ai/v1/speech/stream', {
    method:'POST', headers:{'api-key':apiKey,'Content-Type':'application/json'},
    body:JSON.stringify({text,voiceId,model:'FALCON',format:'MP3',sampleRate:24000,channelType:'MONO'}),
    signal:AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error('Phone support briefing could not be prepared. Please retry.');
  const audio = new Uint8Array(await response.arrayBuffer());
  if (!audio.length || audio.length > 5_000_000) throw new Error('Phone support briefing audio is invalid.');
  return audio;
}
