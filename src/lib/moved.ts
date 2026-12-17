// Events whose page was joined to the one of another event: their old addresses lead to it.

/** The id of the event that is gone, and of the one in its place. */
export const MOVED: Record<string, string> = {
  // "Villa Navideña 2026" was published once for each Saturday, and it is open every day.
  '914XehZVXGnvDNtGlVkq': 'MqkbfQFcBTGL8t8N9oyG',
  xm2uf7fiX36PlewqvBBM: 'MqkbfQFcBTGL8t8N9oyG',
  gy5dLF0B3jiWbJ9anwbs: 'MqkbfQFcBTGL8t8N9oyG',
};

/** The addresses that were in the sitemap: the last part of /event/.../ */
export const MOVED_SLUGS = Object.keys(MOVED).map((id) => ({ id, slug: `villa-navidena-2026-${id}` }));
