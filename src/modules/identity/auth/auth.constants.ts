export const SESSION_IDLE_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_JWT_TTL_SECONDS = SESSION_IDLE_MS / 1000;
export const SESSION_COOKIE_NAME = 'taskd_session';

export const LOGIN_MAX_FAILED_ATTEMPTS = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

// Hash Argon2id d'un mot de passe factice, utilisé uniquement pour égaliser
// le temps de réponse quand l'email est inconnu. Aucun compte ne l'utilise.
export const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$igEleGSJM7x5NqlhPh8uBA$slTeFJjLvFenMoDgG3PTb5e9L77UZX/b9d6A0oGLxa0';
