import { z } from "zod";

export const signUpSchema = z.object({
  email: z.string().min(1, "Email is required").email("Enter a valid email address"),
});

export const signInSchema = z.object({
  email: z.string().min(1, "Email is required").email("Enter a valid email address"),
});

export const otpSchema = z.object({
  code: z
    .string()
    .length(6, "Code must be exactly 6 characters")
    .regex(/^[a-zA-Z0-9]+$/, "Code must contain only letters and digits"),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type OTPInput = z.infer<typeof otpSchema>;
