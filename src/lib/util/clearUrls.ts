// Native port of Fog Client's Clear URLs plugin: strips tracking parameters from links you send.

const ANY_SITE = [
  /^utm_/, /^fbclid$/, /^gclid$/, /^dclid$/, /^gbraid$/, /^wbraid$/, /^msclkid$/, /^yclid$/,
  /^twclid$/, /^ttclid$/, /^mc_(cid|eid)$/, /^_hs(enc|mi)$/, /^mkt_tok$/, /^igsh(id)?$/, /^ref_src$/, /^ref_url$/,
];
const PER_SITE: Record<string, RegExp[]> = {
  "youtube.com": [/^si$/, /^pp$/, /^feature$/],
  "youtu.be": [/^si$/, /^feature$/],
  "open.spotify.com": [/^si$/, /^context$/],
  "x.com": [/^s$/, /^t$/],
  "twitter.com": [/^s$/, /^t$/],
  "instagram.com": [/^igsh(id)?$/, /^img_index$/],
  "tiktok.com": [/^_r$/, /^_t$/, /^is_from_webapp$/, /^sender_device$/],
  "reddit.com": [/^share_id$/, /^rdt$/],
};

function siteRules(host: string): RegExp[] {
  host = host.replace(/^www\.|^m\./, "");
  for (const [site, rules] of Object.entries(PER_SITE)) if (host === site || host.endsWith(`.${site}`)) return rules;
  return [];
}

function clean(link: string): string {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return link;
  }
  const rules = [...ANY_SITE, ...siteRules(url.hostname)];
  const drop = [...url.searchParams.keys()].filter((k) => rules.some((r) => r.test(k)));
  if (!drop.length) return link;
  drop.forEach((k) => url.searchParams.delete(k));
  return url.toString();
}

export const clearUrls = (text: string) => text.replace(/https?:\/\/[^\s<>]+/g, clean);
