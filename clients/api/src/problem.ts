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
