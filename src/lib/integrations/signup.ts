export type Signup = {
  code: string; account: string; phone: string; pin: string;
  template: string; language: string; country: string;
};
const id = (value: unknown): value is string => typeof value === 'string' && /^\d{5,30}$/.test(value);

export function signupEvent(origin: string, raw: unknown) {
  if (!['https://www.facebook.com', 'https://web.facebook.com'].includes(origin)) return;
  try {
    const event = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (event?.type !== 'WA_EMBEDDED_SIGNUP') return;
    if (event.event !== 'FINISH') return { error: 'Signup stopped. Select a Cloud API number and try again.' };
    const data = event.data;
    const accounts = data?.messaging_account_ids ?? [data?.waba_id];
    if (data?.is_on_biz_app || !Array.isArray(accounts) || accounts.length !== 1 || !id(accounts[0]) || !id(data?.phone_number_id))
      return { error: 'Select one business account and one Cloud API phone number.' };
    return { account: accounts[0], phone: data.phone_number_id as string };
  } catch { return; }
}

export function validSignup(s: Signup) {
  return !!s && ['code','pin','template','language','country'].every(k => typeof s[k as keyof Signup] === 'string')
    && id(s.phone) && id(s.account) && /^\S{1,4096}$/.test(s.code) && /^\d{6}$/.test(s.pin)
    && /^[a-z0-9_]{1,100}$/.test(s.template) && /^[a-z]{2}(_[A-Z]{2})?$/.test(s.language)
    && /^\d{0,3}$/.test(s.country);
}
