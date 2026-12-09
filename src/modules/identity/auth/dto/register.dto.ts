import { ApiProperty } from '@nestjs/swagger';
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
  @ApiProperty({ example: 'Houngbo', minLength: 2, maxLength: 100 })
  @Transform(({ value }) => normalizeText(value))
  @IsString()
  @Length(2, 100)
  lastName!: string;

  @ApiProperty({ example: 'Aïcha Marie', minLength: 2, maxLength: 100 })
  @Transform(({ value }) => normalizeText(value))
  @IsString()
  @Length(2, 100)
  firstName!: string;

  @ApiProperty({ example: '+2290197123456' })
  @Transform(({ value }) => normalizeText(value))
  @IsString()
  @Matches(/^\+229\d{10}$/, {
    message: 'phoneNumber must be +229 followed by 10 digits',
  })
  phoneNumber!: string;

  @ApiProperty({ example: 'aicha.houngbo@example.com', maxLength: 254 })
  @Transform(({ value }) => normalizeEmail(value))
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({
    example: 'Développeuse front-end',
    minLength: 2,
    maxLength: 100,
  })
  @Transform(({ value }) => normalizeText(value))
  @IsString()
  @Length(2, 100)
  profession!: string;

  @ApiProperty({
    example: 'Motdepasse2026',
    minLength: 8,
    maxLength: 128,
    writeOnly: true,
  })
  @IsString()
  @Length(8, 128)
  @Matches(/[A-Za-z]/, { message: 'password must contain at least one letter' })
  @Matches(/\d/, { message: 'password must contain at least one digit' })
  password!: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  @Equals(true, { message: 'acceptCgu must be true' })
  acceptCgu!: boolean;

  @ApiProperty({ enum: REGISTRATION_ROLES })
  @IsIn(REGISTRATION_ROLES, {
    message: 'role must be delegator, collaborator or both',
  })
  role!: RegistrationRole;
}
