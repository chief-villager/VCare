/** What a failed request tells the person: `code` (such as `Patients.NotFound`) picks the message. */
export interface ApiProblem {
  status: number;
  code: string | null;
  title: string;
  detail: string | null;
}

/** Reads problem details from an error body, which may be anything, such as text from a proxy. */
export function toProblem(status: number, body: unknown): ApiProblem {
  const fields: Record<string, unknown> = typeof body === "object" && body !== null ? { ...body } : {};
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  return {
    status,
    code: text(fields.code),
    title: text(fields.title) ?? "Error",
    detail: text(fields.detail),
  };
}

/**
 * Whether a failed answer refuses: a 4xx other than 429, such as an expired session or a closed
 * account. A 429, a 5xx, or no answer at all means the API couldn't say, which is not the same.
 */
export function isRefusal(status: number): boolean {
  return status >= 400 && status < 500 && status !== 429;
}
