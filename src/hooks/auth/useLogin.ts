/**
 * useLogin.ts
 *
 * React Query mutation hook for POST /auth/login.
 *
 * Responsibilities:
 *   - Call authService.login
 *   - On success: persist tokens to localStorage
 *
 * The hook does NOT navigate — the caller (LoginPage) handles that in
 * its own onSuccess callback so navigation logic stays in the page layer.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { authService } from '@/services/auth.service';
import { TOKEN_KEY, REFRESH_TOKEN_KEY } from '@/lib/apiClient';
import type { LoginRequest, AuthLoginResponse } from '@/types/auth.types';
import { queryKeys } from '@/lib/queryKeys';

export const useLogin = () => {
  const queryClient = useQueryClient();

  return useMutation<AuthLoginResponse, unknown, LoginRequest>({
    mutationFn: authService.login,
    onSuccess: (data) => {
      localStorage.setItem(TOKEN_KEY, data.data.session.accessToken);
      localStorage.setItem(REFRESH_TOKEN_KEY, data.data.session.refreshToken);
      queryClient.setQueryData(queryKeys.me, data.data.user);
    },
  });
};
