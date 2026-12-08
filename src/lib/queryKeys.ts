/**
 * queryKeys.ts
 *
 * Single source of truth for all React Query cache keys.
 *
 * Rules:
 *   - Always use these factories never write inline string arrays in hooks.
 *   - Key hierarchy: [domain, ...identifiers]
 *   - Invalidating a parent key (e.g. queryKeys.properties) automatically
 *     invalidates all children (e.g. queryKeys.property('123')).
 */

export const queryKeys = {
  subscriptionPlans: ['subscription-plans'] as const,

  /** Authenticated user profile from /auth/me */
  me: ['me'] as const,

  /** All users list */
  users: ['users'] as const,
  /** Single user by ID */
  user: (id: string) => ['users', id] as const,

  /** All properties list */
  properties: ['properties'] as const,
  /** Single property by ID */
  property: (id: string) => ['properties', id] as const,

  /** All reviews */
  reviews: ['reviews'] as const,
  /** Reviews submitted by the currently authenticated user */
  myReviews: ['reviews', 'mine'] as const,
  myReviewsFor: (userId: string) => ['reviews', 'mine', userId] as const,
  /** Single review by ID */
  review: (id: string) => ['reviews', id] as const,
  /** All reviews for a specific property */
  propertyReviews: (propertyId: string) =>
    ['reviews', 'property', propertyId] as const,
  postcodeReviews: (postcodeId: string) =>
    ['reviews', 'postcode', postcodeId] as const,
  postcode: (code: string) => ['postcode', code] as const,} as const;
