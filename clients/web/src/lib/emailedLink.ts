/** What a link in one of the API's emails carries: whose address, and the token that proves it. */
export interface EmailedLink {
  email: string;
  token: string;
}

/**
 * Reads an emailed link's search parameters. A missing one reads as empty, which the API
 * refuses as a bad link, so the page can say so.
 */
export function emailedLinkSearch(search: Record<string, unknown>): EmailedLink {
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return { email: text(search.email), token: text(search.token) };
}
