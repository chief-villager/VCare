// Reads the email the API sent, from the Mailpit that scripts/e2e.sh starts. The script sets
// both variables; the defaults are its own.
const mailpit = `http://localhost:${process.env.E2E_MAILPIT_PORT ?? "8025"}`;
const app = process.env.E2E_BASE_URL ?? "http://localhost:8080";

/** What Mailpit's search gives, newest first. */
interface Search {
  messages: { ID: string }[];
}

interface Message {
  HTML: string;
}

/**
 * The first link to `pathPrefix` on the app in the newest email to `address`. The API sends email
 * as it answers, so this waits up to 10 seconds for one with such a link.
 */
export async function latestLinkTo(address: string, pathPrefix: string): Promise<string> {
  const wanted = `${app}${pathPrefix}`;
  const giveUpAt = Date.now() + 10_000;
  for (;;) {
    const link = (await linksInNewestTo(address)).find((href) => href.startsWith(wanted));
    if (link !== undefined) return link;
    if (Date.now() > giveUpAt) {
      throw new Error(`No email to ${address} with a link to ${wanted} arrived within 10 seconds`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

async function linksInNewestTo(address: string): Promise<string[]> {
  const search = (await get(`/api/v1/search?${new URLSearchParams({ query: `to:"${address}"` })}`)) as Search;
  const newest = search.messages[0];
  if (newest === undefined) return [];
  const message = (await get(`/api/v1/message/${newest.ID}`)) as Message;
  // The API writes each link into an href, where "&" may be written "&amp;".
  return [...message.HTML.matchAll(/href="([^"]*)"/g)].map(([, href = ""]) => href.replaceAll("&amp;", "&"));
}

async function get(path: string): Promise<unknown> {
  const response = await fetch(`${mailpit}${path}`);
  if (!response.ok) throw new Error(`Mailpit answered ${path} with ${response.status}`);
  return response.json();
}
