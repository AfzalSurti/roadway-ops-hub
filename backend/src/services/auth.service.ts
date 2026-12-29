import ms from "ms";
import { env } from "../config/env.js";
import { refreshTokenRepository } from "../repositories/refresh-token.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { comparePassword, hashPassword } from "../utils/password.js";
import { badRequest, forbidden, unauthorized } from "../utils/errors.js";
import { hashToken, signAccessToken, signRefreshToken, verifyRefreshToken } from "../utils/jwt.js";

export const authService = {
  /** `login` is the email, or the username the Travel Desk gave (e.g. afzal.surti). */
  async login(login: string, password: string) {
    const name = login.trim();
    const user = name.includes("@")
      ? ((await userRepository.findByEmail(name)) ?? (await userRepository.findByEmail(name.toLowerCase())))
      : await userRepository.findByUsername(name.toLowerCase());
    if (!user) {
      throw unauthorized("Invalid email or password");
    }

    const validPassword = await comparePassword(password, user.passwordHash);
    if (!validPassword) {
      throw unauthorized("Invalid email or password");
    }
    if (!user.isActive) {
      throw forbidden("This account is deactivated. Please contact the Travel Desk.");
    }

    const tokenPayload = {
      sub: user.id,
      role: user.role,
      email: user.email
    };

    const accessToken = signAccessToken(tokenPayload);
    const refreshToken = signRefreshToken(tokenPayload);
    const expiresAt = new Date(Date.now() + ms(env.JWT_REFRESH_EXPIRES_IN as ms.StringValue));

    await refreshTokenRepository.create({
      tokenHash: hashToken(refreshToken),
      userId: user.id,
      expiresAt
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        username: user.username,
        mustChangePassword: user.mustChangePassword,
        quotationCategory: user.quotationCategory
      }
    };
  },

  /** Change one's own password; clears the "change it at the next login" mark. */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await userRepository.findById(userId);
    if (!user) throw unauthorized();
    if (!(await comparePassword(currentPassword, user.passwordHash))) {
      throw badRequest("The current password is wrong");
    }
    if (currentPassword === newPassword) {
      throw badRequest("Choose a new password that is different from the current one");
    }
    await userRepository.updateById(userId, { passwordHash: await hashPassword(newPassword), mustChangePassword: false });
    return { changed: true };
  },

  async refresh(refreshToken: string) {
    const payload = verifyRefreshToken(refreshToken);
    const tokenHash = hashToken(refreshToken);

    const storedToken = await refreshTokenRepository.findValidToken(tokenHash);
    if (!storedToken || storedToken.userId !== payload.sub) {
      throw unauthorized("Refresh token is invalid or revoked");
    }
    if (!storedToken.user.isActive) {
      throw unauthorized("Refresh token is invalid or revoked");
    }

    const accessToken = signAccessToken({
      sub: storedToken.user.id,
      role: storedToken.user.role,
      email: storedToken.user.email
    });

    return { accessToken };
  },

  async logout(refreshToken: string) {
    if (!refreshToken) {
      throw badRequest("refreshToken is required");
    }

    await refreshTokenRepository.revokeByHash(hashToken(refreshToken));
    return { loggedOut: true };
  }
};