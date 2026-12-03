import { SignInExpiredError } from '../../app/ports'

/**
 * True for Google's answer to a refresh token that expired or was revoked. google-auth-library
 * rejects with message `invalid_grant`, or with the JSON of the response for a ReAuth demand.
 */
export function isExpiredGrant(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const e = error as { message?: unknown; response?: { data?: { error?: unknown } } }
  if (e.response?.data?.error === 'invalid_grant') return true
  return typeof e.message === 'string' && /\binvalid_grant\b/.test(e.message)
}

/**
 * Wraps every method of `service` so an expired grant rejects with SignInExpiredError. Every
 * wrapped method becomes async, as the mail, calendar and rule port methods already are.
 */
export function reportExpiredGrant<T extends object>(service: T): T {
  return new Proxy(service, {
    get(target, property, receiver) {
      const value: unknown = Reflect.get(target, property, receiver)
      if (typeof value !== 'function') return value
      return async (...args: unknown[]) => {
        try {
          return await (value as (...a: unknown[]) => unknown).apply(target, args)
        } catch (error) {
          throw isExpiredGrant(error) ? new SignInExpiredError() : error
        }
      }
    }
  })
}
