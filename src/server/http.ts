// Error responses carry a stable code; the UI maps codes to localized text.
export function errorResponse(status: number, code: string): Response {
  return Response.json({ error: { code } }, { status });
}
