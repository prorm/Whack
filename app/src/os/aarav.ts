import type { EvidenceMap } from './evidence.ts'

export const FILM_JD = 'Investigate failed payment transactions in JavaScript using SQL. Identify API errors in REST APIs. Fix bugs without introducing regressions. Write an incident report.'
export const MOMENTS = ['Work compiler', 'Shared foundation', 'Career GPS', 'Opportunity Exchange', 'Market delta']
export const momentRoute = (n: number) => ['demand', 'demand', 'gps', 'exchange', 'demand'][n - 1]
export function aaravEvidence(moment: number): EvidenceMap {
  const ids = moment < 3 ? ['programming'] : moment === 3 ? ['programming', 'http-apis', 'log-analysis', 'incident-response', 'payments-idempotency', 'reconciliation', 'spreadsheets'] : ['programming', 'http-apis', 'api-debugging', 'incident-response', 'regression-testing', 'log-analysis', 'payments-idempotency', 'reconciliation', 'spreadsheets']
  return Object.fromEntries(ids.map(id => [id, { state: 'evidenced', level: 'DEMO evidence', source: 'Fictional film fixture' }]))
}
export function demoActive() {
  return [location.search, location.hash.split('?')[1]].some(query => new URLSearchParams(query).get('demo') === 'aarav')
}
export function filmMoment() {
  const n = Number(new URLSearchParams(location.hash.split('?')[1]).get('moment'))
  return n >= 1 && n <= 5 && Number.isInteger(n) ? n : 1
}
