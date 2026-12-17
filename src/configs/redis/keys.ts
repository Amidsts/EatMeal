export const redisKeys = {
  cartKey: (customerId: string) => `cart:${customerId}`,
  otpKey: (purpose: string, sendTo: string) => `${purpose}:${sendTo}`,
  ipRateLimitKey: (ip: string, scope: string) => `rl:ip:${scope}:${ip}`,
  emailRateLimitKey: (email: string, scope: string) =>
    `rl:${scope}:${email}`,

  userRateLimitKey: (userId: string, scope: string) =>
    `rl:user:${scope}:${userId}`,
  configKey: (key: string) => `config:${key}`,
  quoteKey: (quoteId: string) => `quote:${quoteId}`,
  listingKey: (listingId: string) => `listing:${listingId}`,
  // Rounded to 5 decimals (~1 m) so nearby pins share a cache entry.
  geoReverseKey: (lat: number, lng: number) =>
    `geo:reverse:${lat.toFixed(5)}:${lng.toFixed(5)}`,
};
