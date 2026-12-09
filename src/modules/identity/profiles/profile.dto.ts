import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  ValidateNested,
} from 'class-validator';

function trim(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateJobProfileDto {
  @ApiProperty({ minLength: 3, maxLength: 80 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(3, 80)
  title!: string;
}

export class UpdateJobProfileDto {
  @ApiPropertyOptional({ minLength: 3, maxLength: 80 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(3, 80)
  title?: string;
}

export class UpsertCvDto {
  @ApiProperty({ minLength: 1, maxLength: 160 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 160)
  function!: string;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null ? null : trim(value)))
  @IsString()
  @MaxLength(2000)
  biography?: string | null;
}

export class ExperienceDto {
  @ApiProperty({ minLength: 1, maxLength: 160 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 160)
  name!: string;

  @ApiProperty({ example: '2024-01-01' })
  @IsDateString({ strict: true })
  startDate!: string;

  @ApiPropertyOptional({ example: '2024-12-31', nullable: true })
  @IsOptional()
  @IsDateString({ strict: true })
  endDate?: string | null;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null ? null : trim(value)))
  @IsString()
  @MaxLength(2000)
  activity?: string | null;
}

export class UpdateExperienceDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 160 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 160)
  name?: string;

  @ApiPropertyOptional({ example: '2024-01-01' })
  @IsOptional()
  @IsDateString({ strict: true })
  startDate?: string;

  @ApiPropertyOptional({ example: '2024-12-31', nullable: true })
  @IsOptional()
  @IsDateString({ strict: true })
  endDate?: string | null;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null ? null : trim(value)))
  @IsString()
  @MaxLength(2000)
  activity?: string | null;
}

export class CvSkillDto {
  @ApiProperty()
  @IsUUID()
  skillId!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null ? null : trim(value)))
  @IsString()
  @MaxLength(500)
  function?: string | null;
}

export class ReplaceCvSkillsDto {
  @ApiProperty({ type: [CvSkillDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CvSkillDto)
  skills!: CvSkillDto[];
}

export class ProfileIdParamsDto {
  @IsUUID()
  id!: string;
}

export class PageQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  page = 1;
}
