import { GRAPH_VERSION } from './meta.ts';
import { validSignup, type Signup } from './signup.ts';

export async function onboardNumber(s: Signup, appId: string, secret: string, request = fetch) {
  if (!validSignup(s) || !appId || !secret) throw new Error('Invalid signup');
  const base = 'https://graph.facebook.com/' + GRAPH_VERSION + '/';
  const call = async (path: string, init: RequestInit) => {
    const response = await request(base + path, { ...init, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Meta rejected signup');
    return response.json();
  };
  const { access_token: token } = await call('oauth/access_token', {
    method: 'POST', body: new URLSearchParams({ client_id: appId, client_secret: secret, code: s.code })
  });
  if (typeof token !== 'string' || !token) throw new Error('Missing token');
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const phones = await call(s.account + '/phone_numbers?fields=id,status&limit=100', { headers });
  const phone = phones.data?.find((p: { id: string }) => p.id === s.phone);
  if (!phone) throw new Error('Number outside account');
  const templates = await call(s.account + '/message_templates?fields=name,language,status,components&name=' + s.template, { headers });
  type Component = { type: string; text?: string; format?: string };
  const approved = templates.data?.some((t: { name: string; language: string; status: string; components: Component[] }) =>
    t.name === s.template && t.language === s.language && t.status === 'APPROVED'
    && t.components.some(c => c.type === 'BODY' && c.text?.match(/{{.*?}}/g)?.join() === '{{1}}')
    && t.components.every(c => c.type === 'BODY' || c.type === 'FOOTER' || (c.type === 'HEADER' && c.format === 'TEXT' && !c.text?.includes('{{'))));
  if (!approved) throw new Error('Template unavailable');
  const post = async (path: string, body: object) => {
    const result = await call(path, { method: 'POST', headers, body: JSON.stringify(body) });
    if (result.success !== true) throw new Error('Incomplete setup');
  };
  if (phone.status !== 'CONNECTED') await post(s.phone + '/register', { messaging_product: 'whatsapp', pin: s.pin });
  await post(s.account + '/subscribed_apps', {});
  return token as string;
}
