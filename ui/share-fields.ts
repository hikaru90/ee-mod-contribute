import type { ShareItemState } from '../share/service'
import type { HubContributionV1 } from 'eigen-sdk/official'
import { m } from './m'

/**
 * What a shared proposal carries, in plain words, one line per contract
 * field (src/lib/contribute/contract.ts) — typed by the contract, so a
 * new field cannot ship without its line here.
 */
export const SHARED_FIELDS: Record<keyof HubContributionV1, () => string> = {
  v: m.contribute_field_v,
  remote_id: m.contribute_field_remote_id,
  summary: m.contribute_field_summary,
  language: m.contribute_field_language,
  kind: m.contribute_field_kind,
  area: m.contribute_field_area,
  status: m.contribute_field_status,
  score: m.contribute_field_score,
  app_version: m.contribute_field_app_version,
  created_day: m.contribute_field_created_day,
  shipped_day: m.contribute_field_shipped_day,
  company_name: m.contribute_field_company_name,
}

/** What never leaves the company. */
export const NEVER_SHARED: readonly (() => string)[] = [
  m.contribute_never_people,
  m.contribute_never_words,
  m.contribute_never_times,
  m.contribute_never_company,
]

export const SHARE_STATE_LABEL: Record<ShareItemState, () => string> = {
  waiting: m.contribute_share_state_waiting,
  shared: m.contribute_share_state_shared,
  not_shared: m.contribute_share_state_not_shared,
  failed: m.contribute_share_state_failed,
}
