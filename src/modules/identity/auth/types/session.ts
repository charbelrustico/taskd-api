import type { Request } from 'express';
import type { PublicUser } from './registration';

export interface SessionTokenPayload {
  sub: string;
  sid: string;
}

export interface AuthenticatedRequest extends Request {
  user: PublicUser;
  sessionId: string;
}
