export const redisKeys = {
  cartKey: (customerId: string) => `cart:${customerId}`,
  otpAuthKey: (email: string) => `otp:auth:${email}`,
  ipRateLimitKey: (ip: string, scope: string) => `rl:ip:${scope}:${ip}`,
  emailRateLimitKey: (email: string, scope: string) =>
    `rl:email:${scope}:${email}`,
  configKey: (key: string) => `config:${key}`,
};
