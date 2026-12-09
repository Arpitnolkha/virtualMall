import 'server-only';
export function phoneConfig() {
  const env = process.env;
  if (env.PSTN_ENABLED !== 'true') throw new Error('Phone support is not enabled yet.');
  if (env.VERCEL) throw new Error('Phone support requires a persistent server. Shared durable call storage is not configured for Vercel yet.');
  const required = (key: string) => { const value = env[key]?.trim(); if (!value) throw new Error(`Phone support configuration missing: ${key}`); return value; };
  const appId = required('AGORA_APP_ID'), certificate = required('AGORA_APP_CERTIFICATE');
  const authorization = required('AGORA_PSTN_AUTHORIZATION');
  if (/[\r\n]/.test(authorization)) throw new Error('Invalid PSTN authorization format.');
  const from = required('VOBIZ_CALLER_ID'), to = required('SUPPORT_PHONE_NUMBER');
  if (![from, to].every(n => /^\+[1-9]\d{7,14}$/.test(n))) throw new Error('Phone numbers must include +country code, without spaces.');
  if (from === to) throw new Error('Support destination must differ from the outbound caller ID to avoid routing loops.');
  const domain = required('VOBIZ_SIP_DOMAIN');
  if (!/^[a-zA-Z0-9.-]+$/.test(domain)) throw new Error('Use a SIP trunk hostname without a scheme or parameters.');
  const port = Number(env.VOBIZ_SIP_PORT || 5060), transport = env.VOBIZ_SIP_TRANSPORT || 'udp';
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !['udp','tcp','tls'].includes(transport)) throw new Error('Invalid SIP transport or port.');
  const username = env.VOBIZ_SIP_USERNAME?.trim() || '', password = env.VOBIZ_SIP_PASSWORD || '';
  if (Boolean(username) !== Boolean(password) || /[;\r\n]/.test(username + password)) throw new Error('Invalid SIP credentials: supply both values without semicolons or newlines.');
  const region = env.AGORA_PSTN_REGION || 'AREA_CODE_AS';
  if (!['AREA_CODE_AS','AREA_CODE_EU','AREA_CODE_NA'].includes(region)) throw new Error('Invalid PSTN region.');
  const base = new URL(required('PSTN_PUBLIC_BASE_URL'));
  if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash) throw new Error('PSTN_PUBLIC_BASE_URL must be a public HTTPS origin.');
  const seconds = Number(env.PSTN_MAX_CALL_SECONDS || 600);
  if (!Number.isInteger(seconds) || seconds < 60 || seconds > 1800) throw new Error('Call duration must be between 60 and 1800 seconds.');
  const sip = `${domain}:${port};transport=${transport}${username ? `;username=${username};password=${password}` : ''}${env.VOBIZ_SIP_SRTP === 'true' ? ';srtp=true' : ''}`;
  return { appId, certificate, authorization, from, to, region, sip, base: base.origin, seconds };
}
