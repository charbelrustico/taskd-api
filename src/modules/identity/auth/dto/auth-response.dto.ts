import { ApiProperty } from '@nestjs/swagger';

export class PublicUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Houngbo' })
  lastName!: string;

  @ApiProperty({ example: 'Aïcha Marie' })
  firstName!: string;

  @ApiProperty({ example: 'aicha.houngbo@example.com' })
  email!: string;

  @ApiProperty({ example: '+2290197123456' })
  phoneNumber!: string;

  @ApiProperty({ example: 'Développeuse front-end' })
  profession!: string;

  @ApiProperty({ enum: ['delegator', 'collaborator', 'both', 'none'] })
  role!: string;
}

export class AuthResponseDto {
  @ApiProperty({ type: () => PublicUserDto })
  user!: PublicUserDto;
}
