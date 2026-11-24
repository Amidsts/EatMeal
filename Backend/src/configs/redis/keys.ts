export const redisKeys = {
  cartKey: (customerId: string) => `cart:${customerId}`,
  otpAuthKey: (email: string) => `otp:auth:${email}`,
  ipRateLimitKey: (ip: string, scope: string) => `rl:ip:${scope}:${ip}`,
};
