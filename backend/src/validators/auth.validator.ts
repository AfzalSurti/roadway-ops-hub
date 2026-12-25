import { z } from "zod";

export const loginSchema = z.object({
  /** The email, or the username the Travel Desk gave (e.g. afzal.surti). */
  email: z.string().trim().min(3),
  password: z.string().min(6)
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20)
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, "The new password must be at least 8 characters").max(128)
});
