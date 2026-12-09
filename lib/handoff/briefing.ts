/** A bounded customer-provided handoff note, not a full conversation transcript. */
export interface HandoffBriefing { reason: string; language: 'en' | 'hi' | 'hinglish'; }
export function readBriefing(value: unknown): HandoffBriefing {
  if (value == null) return {reason: 'Customer requested human assistance', language: 'en'};
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('BAD_REQUEST');
  const data = value as Record<string,unknown>;
  if (typeof data.reason !== 'string' || !data.reason.trim() || data.reason.length > 500 || !['en','hi','hinglish'].includes(String(data.language))) throw new Error('BAD_REQUEST');
  return {reason: data.reason.replace(/[\u0000-\u001f\u007f]/g,' ').trim(), language: data.language as HandoffBriefing['language']};
}
export function spokenBriefing(product: string | null, briefing: HandoffBriefing, quantity = 0) {
  const language = {en:'English',hi:'Hindi',hinglish:'Hindi and English'}[briefing.language];
  return `Showroom handoff. Selected product: ${product || 'general showroom assistance'}. ${quantity ? `Cart quantity: ${quantity}. ` : ''}The customer says they need help with: ${briefing.reason}. Their conversation language is ${language}. The customer will be connected after this briefing.`;
}
