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

export const completeProfileSchema = z.object({
  fullName: z.string().min(2, "Full name must be at least 2 characters"),
  countryCode: z.string().min(1, "Country code is required"),
  phoneNumber: z.string().min(7, "Enter a valid phone number"),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type OTPInput = z.infer<typeof otpSchema>;
export type CompleteProfileInput = z.infer<typeof completeProfileSchema>;
