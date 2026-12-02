import { SetMetadata } from '@nestjs/common';
import type { RegistrationRole } from '../../modules/identity/auth/types/registration';

export type Capability = Exclude<RegistrationRole, 'both'>;

export const REQUIRED_CAPABILITIES = 'required-capabilities';

export const RequireRoles = (...capabilities: Capability[]) =>
  SetMetadata(REQUIRED_CAPABILITIES, capabilities);
