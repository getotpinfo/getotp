/** Pulls the most likely verification code (4–10 digits, optional space/dash grouping) out of an SMS body. */
export function extractCode(body: string): string | undefined {
  return body.match(/\b\d[\d -]{3,8}\d\b/)?.[0]?.replace(/\D/g, '') || undefined;
}
