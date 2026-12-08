import { apiRequest } from "./client";

/**
 * Verified against live /api/v1/auth/* responses in Task 6.1.1.
 */
export interface UserDto {
  id: string;
  email: string;
  currency_code: string;
  created_at: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: UserDto;
}

export interface RegisterInput {
  email: string;
  password: string;
  currencyCode?: string;
}

export interface RegisterResponse {
  user: UserDto;
  token?: string;
}

export interface UserEnvelopeResponse {
  user: UserDto;
}

export interface UpdateCurrencyInput {
  currencyCode: string;
}

export const authApi = {
  login(input: LoginInput): Promise<LoginResponse> {
    return apiRequest<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
      skipAuth: true,
    });
  },

  register(input: RegisterInput): Promise<RegisterResponse> {
    return apiRequest<RegisterResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
      skipAuth: true,
    });
  },

  getMe(): Promise<UserEnvelopeResponse> {
    return apiRequest<UserEnvelopeResponse>("/auth/me", {
      method: "GET",
    });
  },

  updateCurrency(input: UpdateCurrencyInput): Promise<UserEnvelopeResponse> {
    return apiRequest<UserEnvelopeResponse>("/auth/currency", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },
};
