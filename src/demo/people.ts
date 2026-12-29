import type { MemberRole } from '@/types/database'

/** Its own file: the bar needs the names, not the whole year of transactions. */
export const RINA = '11111111-1111-4111-8111-111111111111'
export const BUDI = '22222222-2222-4222-8222-222222222222'
export const RATNA = '33333333-3333-4333-8333-333333333333'

const person = (id: string, firstName: string, role: MemberRole) => ({
  id,
  firstName,
  name: `${firstName} Wirawan`,
  email: `${firstName.toLowerCase()}@example.com`,
  role,
})

export const PEOPLE = [person(RINA, 'Rina', 'owner'), person(BUDI, 'Budi', 'editor'), person(RATNA, 'Ratna', 'viewer')]
