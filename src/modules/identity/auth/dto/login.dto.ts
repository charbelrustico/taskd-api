import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, MaxLength } from 'class-validator';
import { normalizeEmail } from '../normalization';

export class LoginDto {
  @ApiProperty({ example: 'aicha.houngbo@example.com' })
  @Transform(({ value }) => normalizeEmail(value))
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Motdepasse2026', writeOnly: true })
  @IsString()
  @Length(1, 128)
  password!: string;
}
