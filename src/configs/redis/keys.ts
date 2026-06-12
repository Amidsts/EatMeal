export const redisKeys = {
  cartKey: (customerId: string) => `cart:${customerId}`,
  otpKey: (email: string) => `otp:${email}`,
};
