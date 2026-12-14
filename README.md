# Maya’s — Interactive 3D Mall

A panoramic Next.js, React and TypeScript showroom with product galleries, Agora RTC voice, Agora Conversational AI, Murf speech, and an Anam avatar. Customers can browse products, build a demo cart, request an immediate meeting, or confirm a callback date, time and timezone.

## Run

Requires Node.js 20.9 or later.

```sh
npm ci
npm run dev
```

Open [the store](http://127.0.0.1:3015/mall). Browsing works without credentials; voice startup shows a setup notice if credentials are missing.

## Enable live Maya

Configure `.env.local` using `.env.example` as the template:

- `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE`: an Agora project with Conversational AI and the required avatar capability enabled.
- `MURF_API_KEY` and `MURF_VOICE_ID`: your Murf key and voice for streaming Falcon TTS. Set the voice value to a plain ID such as `Anisha`, not a JSON object copied from the voice settings.
- `ANAM_API_KEY` and `ANAM_AVATAR_ID`: Anam credentials and avatar identifier for the Agora Anam integration. If omitted, voice can run with the placeholder avatar.

ARES is the speech recognizer. LLM access uses Agora-managed credentials and the SDK’s supported default preset internally; no LLM key or model environment variable is required. Murf uses your own key (BYOK).

Restart Next.js after filling credentials. Select any product to start Maya automatically. Allow microphone access if prompted; Maya introduces herself and briefly describes your selection. Later product clicks update the same voice session. Mute, End and retry controls remain available.

Credentials stay server-side. `.env.local` is ignored; do not commit populated secrets. Provider accounts and usage are external to this demo. This implementation uses the US Agora service area, English/Hindi ASR (`en-IN,hi-IN`) with VAD end-of-speech detection, and a maximum 30-minute session.

For diagnostic timings open [/mall?debugLatency=true](http://127.0.0.1:3015/mall?debugLatency=true). Provider-internal LLM and TTS timings are deliberately shown as unavailable when not observable over the chosen RTC transport.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Stop the dev server before `npm start`, which uses the same port (3015).

See [PASS2.md](./PASS2.md) for the integration architecture, all 31 requested report items, validation evidence and live acceptance checklist. Local QA screenshots, recordings and diagnostic reports are excluded from this repository.

Sessions, meeting rooms and callback requests are process-local for this standalone demo and reset when the server restarts. Callback confirmation records a demo request; it does not create a calendar booking, send reminders, or dispatch a representative. Checkout does not place a real order.

The session registry is process-local for this standalone demo. A multi-instance deployment needs shared session coordination and application authentication before public use.

## Multilingual speech verification

ARES uses the English/Hindi language list configured in `lib/server/speechConfig.ts`. The SDK serializes this list into `asr.language`; Hinglish has no separate language tag. This requires Agora Agents SDK 2.15.0. Murf voice configuration is unchanged. Mixed-language recognition and spoken response quality still require a live microphone test.

### Phone support (Agora PSTN + Vobiz)

Phone support is an initial **single-process server** integration. It adds a separate
`/phone/[id]` audio-only page: Maya announces the handoff, leaves, the shopper joins
an independent Agora channel as UID 1001, and the PSTN gateway dials human support
through Vobiz as UID 2001. Existing virtual meetings and demo callback requests remain available.

Fill the phone-support section of `.env.local` (mirrored without secrets in
`.env.example`), then restart the server:

- `AGORA_PSTN_AUTHORIZATION`: complete header value issued for the provisioned App ID.
- `VOBIZ_SIP_DOMAIN`, `VOBIZ_SIP_PORT`, `VOBIZ_SIP_TRANSPORT`: outbound trunk settings.
- `VOBIZ_SIP_USERNAME` / `VOBIZ_SIP_PASSWORD`: trunk credentials; leave both empty only for IP allowlisting.
- `VOBIZ_SIP_SRTP`: match provider media encryption settings.
- `VOBIZ_CALLER_ID`: authorized outbound number; `SUPPORT_PHONE_NUMBER`: human destination, both E.164.
- `PSTN_PUBLIC_BASE_URL`: public HTTPS origin or development tunnel to this same server.
- `AGORA_PSTN_REGION`: `AREA_CODE_AS`, `AREA_CODE_EU`, or `AREA_CODE_NA`.
- `PSTN_MAX_CALL_SECONDS`: connected call limit, default 600.
- Set `PSTN_ENABLED=true` only when ready to place real calls.

No Vobiz account API key is needed: Agora authenticates with the outbound SIP trunk.
The backend fixes the destination; clients cannot choose arbitrary phone numbers.
The gateway webhook uses a per-call random secret in its URL. Do not log callback
query strings or gateway request bodies (the latter include SIP credentials).
The gateway's `call_ringing` event is documented as a timed setup event, so the UI
says "Waiting for support to answer" rather than claiming confirmed carrier ringing.

Validation: select Call support (or say "Connect me via phone"), allow microphone
access, answer the support phone, verify both audio directions, then test hang-up
from both sides, busy/no-answer, cancellation during dialing, and page closure.
The app never automatically retries a paid dial when its outcome is unknown.
While a call is connecting, ending it marks cancellation and hangs up as soon as
its call ID is supplied by the gateway. The provider duration limit remains a
backstop; ending a pending dial before answer is not guaranteed by this API path.

Deployment limitation: call state, leases and deduplication currently live in one
Node process. Phone calling is deliberately rejected when `VERCEL` is set. Before
public/serverless use, replace this store with shared durable storage and a durable
hang-up/lease worker, add authenticated shopper admission and distributed rate
limits, and verify webhook delivery and real Vobiz audio. Do not remove the Vercel
guard without these changes. A process restart loses tracking; the gateway duration
limit still applies to established calls. Automated PSTN tests use mocks.

In manual calls with live Agora PSTN and Vobiz credentials, the phone recipient
confirmed hearing the full briefing followed by two-way audio, including a Hindi
handoff. The shopper also confirmed that the waiting tone stopped. These checks
covered the successful call path on one setup. They did not independently verify
that no microphone audio reached the phone during the briefing.

API reference: https://github.com/AgoraIO-Solutions/pstn-doc#outbound

### Human handoff intake and briefing

Maya collects a short customer-provided reason (or accepts “skip”), retains the selected product, and asks for phone or video when no preference has been supplied. “Now” alone no longer defaults to a video meeting. Explicit future requests retain the callback confirmation flow. The intake note is bounded to 500 characters; no full transcript is copied.

Video meeting participants see the selected product, cart quantity, reason and conversation language in the meeting page. Anyone holding the demo meeting link can see this context; production needs authenticated representative access.

Phone handoffs generate a short spoken note with the existing Murf key/voice before dialing. The browser joins RTC with its microphone unpublished. After the phone answers, an Agora buffer audio track publishes the briefing to the representative without playing it locally. Only after playback finishes is the customer's microphone published and remote audio played locally. An audio-generation or playback failure does not silently skip the briefing: the call is stopped. This is application-managed media gating, not a native gateway whisper parameter or a separate server audio bot. The browser must stay open. No additional Vobiz configuration is required for this implementation. Before deploying, repeat the live test with your own credentials. Speak a test phrase during the briefing and confirm the representative hears the full note without the phrase. Then verify two-way audio and test interrupted playback, cancellation, and hang-up from both ends.
