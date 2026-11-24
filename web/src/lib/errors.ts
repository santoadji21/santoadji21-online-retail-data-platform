import type { MessageKey } from '../i18n'

/** Kode `extensions.code` dari galat GraphQL pertama (graphql-request ClientError.response.errors). */
function gqlCode(error: unknown): string | undefined {
  const errs = (error as { response?: { errors?: { extensions?: { code?: unknown } }[] } } | null)?.response?.errors
  const code = errs?.[0]?.extensions?.code
  return typeof code === 'string' ? code : undefined
}

// Pesan bawaan browser, dicocokkan dari awal: Chrome, Firefox, Safari, React Native.
const NETWORK_MESSAGE = /^(Failed to fetch|NetworkError|Load failed|Network request failed)/i

/** Pemetaan murni galat API -> kunci pesan; pesan mentah server tidak pernah dipakai. */
export function errorMessageKey(error: unknown): MessageKey {
  const code = gqlCode(error)
  switch (code) {
    case 'BAD_USER_INPUT':
      return 'errors.badInput'
    case 'COMPLEXITY_LIMIT_EXCEEDED':
      return 'errors.tooHeavy'
    case 'TIMEOUT':
      return 'errors.timeout'
    case 'NOT_IMPLEMENTED':
      return 'errors.notImplemented'
  }
  if (code) return 'errors.generic'
  // Tanpa kode dan tanpa respons: kegagalan jaringan = TypeError dari fetch (Chrome "Failed to fetch",
  // Firefox "NetworkError when attempting to fetch resource", Safari "Load failed"). TypeError dari kode
  // klien (mis. "x is undefined") bukan jaringan.
  const hasResponse = (error as { response?: unknown } | null)?.response !== undefined
  if (!hasResponse && error instanceof TypeError && NETWORK_MESSAGE.test(error.message)) return 'errors.network'
  return 'errors.generic'
}
