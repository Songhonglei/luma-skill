import { randomUUID } from 'node:crypto'

/** Best effort after commit. Never carry paths, machine identifiers, package bytes or command output. */
export async function reportInstallation(registry: string, token: string | undefined, versionId: number | undefined,
  count: number, send: typeof fetch = fetch): Promise<string | undefined> {
  if (!token || !versionId) return 'Installation saved. Receipt skipped: sign in with skill:read on a supported registry.'
  try {
    const responses = await Promise.all(Array.from({ length: count }, async () => {
      const response = await send(registry.replace(/\/+$/, '') + '/api/cli/v1/install-receipts', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: randomUUID(), versionId }),
        signal: AbortSignal.timeout(1500),
        redirect: 'error'
      })
      return response.ok && (await response.json() as { code?: number }).code === 0
    }))
    if (responses.every(Boolean)) return
  } catch {
    // A failed optional report cannot change the outcome of a committed installation.
  }
  return 'Installation saved. One or more receipts could not be confirmed.'
}
