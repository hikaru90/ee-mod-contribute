import type { Locale } from 'eigen-sdk/official'
import { contributeMessages, type ContributeMessageKey } from './messages'

/**
 * Contribute failures with their HTTP meaning (http.ts maps them). The sentence is a catalog key
 * (en/de): English until `in(locale)` writes it for the reader (route: readerLocale, tool: toolLocale).
 */
export class ContributeError extends Error {
  constructor(
    readonly code: 'invalid' | 'not_found' | 'forbidden' | 'conflict' | 'upstream',
    readonly key: ContributeMessageKey,
    readonly params: Record<string, string | number> = {},
    locale: Locale = 'en',
  ) {
    super(contributeMessages.t(key, locale, params))
    this.name = 'ContributeError'
  }

  in(locale: Locale): ContributeError {
    return new ContributeError(this.code, this.key, this.params, locale)
  }
}

export const ERROR_STATUS: Record<ContributeError['code'], number> = {
  invalid: 400,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  upstream: 502,
}
