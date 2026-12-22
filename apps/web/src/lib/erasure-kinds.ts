/** What one person's deletion removes, by kind of record. */
export const erasureKinds = [
  'applications',
  'history',
  'activities',
  'contacts',
  'followUps',
  'tests',
  'offers',
  'cvs',
  'consents',
  'pool',
  'invitations',
  'messages',
  'filters'
] as const
export type ErasureKind = (typeof erasureKinds)[number]
