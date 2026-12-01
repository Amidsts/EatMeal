export const redisKeys = {
  cartKey: (customerId: string) => `cart:${customerId}`,
  otpKey: (purpose: string, sendTo: string) => `${purpose}:${sendTo}`,
  ipRateLimitKey: (ip: string, scope: string) => `rl:ip:${scope}:${ip}`,
  emailRateLimitKey: (email: string, scope: string) =>
    `rl:${scope}:${email}`,
  configKey: (key: string) => `config:${key}`,
};
