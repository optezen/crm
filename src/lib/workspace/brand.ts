// A business's own web address (name.optezen.com) and logo link. Pure, so the server, the browser and the tests share it.
export type Brand = { slug: string; logo: string | null };
/** Set once the domain answers for every business. Until then addresses are saved and shown, but not offered as links. */
export const CLIENT_DOMAIN = (process.env.NEXT_PUBLIC_CLIENT_DOMAIN ?? '').trim().toLowerCase();
export const SHOWN_DOMAIN = CLIENT_DOMAIN || 'optezen.com';
export const SLUG = /^[a-z0-9]([a-z0-9-]{1,38})[a-z0-9]$/;
/** Longest side and bytes of a stored logo; the database checks them again. */
export const LOGO_SIDE = 320, LOGO_BYTES = 200 * 1024;

/** The business a request is for, from the host it came to: "myshop.optezen.com" is "myshop". Anything else is null. */
export function slugFromHost(host: string | null | undefined, domain = CLIENT_DOMAIN): string | null {
  if (!host || !domain) return null;
  const h = host.toLowerCase().replace(/:\d+$/, '');
  if (!h.endsWith(`.${domain}`)) return null;
  const slug = h.slice(0, -domain.length - 1);
  return SLUG.test(slug) && slug !== 'www' ? slug : null;
}
/** The version is part of the link, so a logo can be cached forever and still change at once. */
export const logoUrl = (b: { slug: string; logo: string | null } | undefined) => (b?.logo ? `/api/public/brand/logo?s=${b.slug}&v=${b.logo}` : undefined);
