import type { AuthUser, SalesRepresentative, SalesRepOption, UserPermissions, UserRole } from '../../shared/types.ts';

export type { AuthUser, SalesRepresentative, SalesRepOption, UserPermissions, UserRole };

export interface LoginRequestModel {
  username: string;
  password: string;
}

export interface SetupAdminRequestModel {
  fullName: string;
  username: string;
  password: string;
  seedSampleCatalog: boolean;
}

export interface AuthTokenResponseModel {
  token: string;
  user: AuthUser;
  tempApiKey: string;
  tempApiKeyExpiresAt: string;
}

export function sanitizeUsername(username: string): string {
  return username.trim();
}
