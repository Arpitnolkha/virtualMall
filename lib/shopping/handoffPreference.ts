/** Conservative, multilingual preference recognition. A product mention alone
 * never authorizes a call. Timing and transport are independent choices. */
export function handoffPreference(text: string, choosing: boolean) {
  const t = text.normalize('NFC').replace(/\u093c/gu, '').replace(/[’']/g, "'").replace(/[०-९]/g, c => String(c.charCodeAt(0) - 2406)).toLowerCase().trim();
  const phone = /\b(?:phone|telephone|audio|voice)\b|(?<![\p{L}\p{M}])(?:फोन|टेलीफोन|ऑडियो|आवाज)(?![\p{L}\p{M}])/u;
  const video = /\b(?:video|virtual)\b|वीडियो/u;
  const requestPart = t.split(/\b(?:because|regarding|about|kyunki)\b|क्योंकि/u)[0];
  const productRequest = /\b(?:buy|purchase|order|compatible|bluetooth|battery|features)\b|\b(?:want|need)\s+(?:(?:new|some|these)\s+)?headphones\b|\b(?:want|need)\s+(?:a(?:\s+new)?|new|this|the)\s+phone(?!\s+(?:call|support))\b|खरीद|ब्लूटूथ|बैटरी/u.test(requestPart);
  const hypothetical = productRequest || /\b(?:if|example|what is|what's|difference|how does|does it|is it|can i use|can these|can this)\b|उदाहरण|अगर|अंतर|फर्क|क्या (?:यह|ये|इस|इन)/u.test(t);
  const request = /\b(?:want|need|prefer|would like|i'd like|let'?s|connect|transfer|call me|ring me|can (?:i|we) (?:talk|speak)|(?:can|could|would) you)\b|चाह|चाहिए|चाहिये|कनेक्ट|जोड़|बात (?:करनी|करना|करूं|करूँ|कर सकता|कर सकती|कर सकते)|कर दीजिए|कीजिए|\b(?:chahiye|chahunga|chahungi|chahta|chahti|baat (?:karni|karna)|connect|kar do|kar dijiye)\b/u.test(t);
  const shortChoice = choosing && /^(?:(?:yes|please|haan|ji|हाँ|हां|जी|कृपया)[,\s]+)?(?:phone|telephone|audio|voice|video|virtual|फोन|ऑडियो|वीडियो)(?:\s+(?:call|कॉल))?(?:\s+(?:please|now|instead|ही|अभी))?[.!?।\s]*$/u.test(t);
  const hasPhone = phone.test(requestPart), hasVideo = video.test(requestPart);
  const rejectPhone = /\b(?:not|no|don't want|do not want)\s+(?:a\s+)?(?:phone|telephone|audio|voice)(?:\s+call)?\b|\b(?:phone|telephone|audio|voice)(?:\s+call)?\s+(?:nahi|nahin)\b|(?:फोन|ऑडियो)(?:\s*कॉल)?\s*नहीं/u.test(t);
  const rejectVideo = /\b(?:not|no|don't want|do not want)\s+(?:a\s+)?(?:video|virtual)(?:\s+call)?\b|\b(?:video|virtual)(?:\s+call)?\s+(?:nahi|nahin)\b|वीडियो(?:\s*कॉल)?\s*नहीं/u.test(t);
  const declineText = t.replace(/\b(?:not now|not later|not tomorrow|don't schedule|do not schedule|abhi nahi|baad mein nahi|kal nahi)\b|अभी नहीं|बाद में नहीं|कल नहीं/gu,'');
  const decline = /\b(?:don't|do not|no need|not interested|nahi|nahin)\b|नहीं|मत/u.test(declineText);
  const positivePhone = hasPhone && !rejectPhone, positiveVideo = hasVideo && !rejectVideo;
  const correction = hasPhone && hasVideo && rejectPhone !== rejectVideo;
  const allowed = !hypothetical && (request || shortChoice || choosing && correction);
  const mode = allowed && (!decline || correction) && positivePhone !== positiveVideo
    ? positivePhone ? 'phone' as const : 'video' as const : undefined;
  // Do not let a rejected option ("not later") become a scheduled callback.
  const timingText = t.replace(/\b(?:not later|not tomorrow|don't schedule|do not schedule|baad mein nahi|kal nahi)\b|बाद में नहीं|कल नहीं/gu, '');
  const later = /\b(?:later|tomorrow|schedule|next week|next month|morning|evening|tonight|afternoon|not now|abhi nahi|baad|kal)\b|(?<![\p{L}\p{M}])(?:बाद|कल|शाम|सुबह)(?![\p{L}\p{M}])|अभी नहीं|अगले (?:हफ्ते|सप्ताह|महीने)|\b\d{4}-\d{2}-\d{2}\b|\bat\s+\d|\b\d{1,2}:\d{2}\b|\d+\s*बजे/u.test(timingText);
  const now = !later && /\b(?:now|instantly|immediately|abhi)\b|अभी/u.test(timingText);
  const informational = /\b(?:what is|what's|difference|how does|does it|is it|can i use|can these|can this)\b|अंतर|फर्क|क्या (?:यह|ये|इस|इन)/u.test(t);
  return { mode, later, now, informational, ambiguous: allowed && positivePhone && positiveVideo && !correction,
    rejected: !hypothetical && (hasPhone || hasVideo) && decline && !correction,
    recognized: Boolean(mode) || allowed && (hasPhone || hasVideo) };
}
