import { Transform } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsIn,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { normalizeEmail, normalizeText } from '../normalization';
import type { RegistrationRole } from '../types/registration';

const REGISTRATION_ROLES: RegistrationRole[] = [
  'delegator',
  'collaborator',
  'both',
];

export class RegisterDto {
  @Transform(({ value }) => normalizeText(value))
  @IsString()
  @Length(2, 100)
  lastName!: string;

  @Transform(({ value }) => normalizeText(value))
  @IsString()
  @Length(2, 100)
  firstName!: string;

  @Transform(({ value }) => normalizeText(value))
  @IsString()
  @Matches(/^\+229\d{10}$/, {
    message: 'phoneNumber must be +229 followed by 10 digits',
  })
  phoneNumber!: string;

  @Transform(({ value }) => normalizeEmail(value))
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @Transform(({ value }) => normalizeText(value))
  @IsString()
  @Length(2, 100)
  profession!: string;

  @IsString()
  @Length(8, 128)
  @Matches(/[A-Za-z]/, { message: 'password must contain at least one letter' })
  @Matches(/\d/, { message: 'password must contain at least one digit' })
  password!: string;

  @IsBoolean()
  @Equals(true, { message: 'acceptCgu must be true' })
  acceptCgu!: boolean;

  @IsIn(REGISTRATION_ROLES, {
    message: 'role must be delegator, collaborator or both',
  })
  role!: RegistrationRole;
}
