/** Rôles acceptés à l'inscription (chaque compte reçoit au moins un rôle). */
export type RegistrationRole = 'delegator' | 'collaborator' | 'both';

/** Rôles possibles d'un compte déjà présent en base (`none` = compte sans rôle). */
export type UserRole = RegistrationRole | 'none';

export interface CreateUserWithSessionInput {
  lastName: string;
  firstName: string;
  email: string;
  phoneNumber: string;
  profession: string;
  passwordHash: string;
  acceptCgu: boolean;
  role: RegistrationRole;
}

export interface CreatedUserSession {
  userId: string;
  sessionId: string;
}

export interface PublicUser {
  id: string;
  lastName: string;
  firstName: string;
  email: string;
  phoneNumber: string;
  profession: string;
  role: UserRole;
}

export interface UserCredentials extends PublicUser {
  passwordHash: string;
  isSuspended: boolean;
}

export interface AuthResult {
  user: PublicUser;
  session: {
    token: string;
    expiresAt: Date;
  };
}

export interface LoginLockoutStatus {
  isLocked: boolean;
  failedCount: number;
  lastFailedAt: Date | null;
  lockedUntil: Date | null;
  retryAfterSeconds: number;
}

export type LoginAttemptOutcome =
  | { kind: 'locked'; retryAfterSeconds: number }
  | { kind: 'invalid' }
  | { kind: 'suspended' }
  | { kind: 'success'; sessionId: string };

export interface ActiveSession {
  user: PublicUser;
  isSuspended: boolean;
}
