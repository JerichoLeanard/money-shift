import bcrypt from "bcryptjs";
import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../../config/env";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "../../shared/errors";
import { authRepository, PublicUserRecord } from "./auth.repository";
import { LoginInput, RegisterInput } from "./auth.schema";

const BCRYPT_SALT_ROUNDS = 12;

// Precomputed dummy hash prevents timing attacks when an email does not exist on login.
const DUMMY_PASSWORD_HASH =
  "$2a$12$CwTycUXWue0Thq9StjUM0uJ8f8W6p8fJ4p6x2x9u1v4Y8p7z3K2mG";

function signAccessToken(user: PublicUserRecord): string {
  const options: SignOptions = {
    subject: user.id,
    expiresIn: env.jwtExpiresIn as SignOptions["expiresIn"],
  };
  return jwt.sign(
    { email: user.email, role: user.role },
    env.jwtSecret,
    options,
  );
}

export const authService = {
  async register(input: RegisterInput) {
    const existing = await authRepository.findByEmail(input.email);
    if (existing) {
      throw new ConflictError("An account with this email already exists");
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);
    const user = await authRepository.createUser({
      email: input.email,
      passwordHash,
      currencyCode: input.currencyCode,
    });

    const token = signAccessToken(user);
    return { token, user };
  },

  async login(input: LoginInput) {
    const existing = await authRepository.findByEmail(input.email);
    const hashToCompare = existing
      ? existing.password_hash
      : DUMMY_PASSWORD_HASH;
    const passwordMatches = await bcrypt.compare(input.password, hashToCompare);

    if (!existing || !passwordMatches) {
      throw new UnauthorizedError("Invalid email or password");
    }

    if (!existing.is_active) {
      throw new ForbiddenError(
        "This account has been suspended. Contact an administrator.",
      );
    }

    const user: PublicUserRecord = {
      id: existing.id,
      email: existing.email,
      role: existing.role,
      currency_code: existing.currency_code,
      is_active: existing.is_active,
      created_at: existing.created_at,
    };

    const token = signAccessToken(user);
    return { token, user };
  },

  async getCurrentUser(userId: string) {
    const user = await authRepository.findById(userId);
    if (!user) {
      throw new NotFoundError("User account not found");
    }
    if (!user.is_active) {
      throw new ForbiddenError(
        "This account has been suspended. Contact an administrator.",
      );
    }
    return { user };
  },

  async updateCurrency(userId: string, currencyCode: string) {
    const user = await authRepository.updateCurrency(userId, currencyCode);
    if (!user) {
      throw new NotFoundError("User account not found");
    }
    return { user };
  },
};
