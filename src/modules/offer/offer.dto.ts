import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const TASK_LEVELS = ['beginner', 'intermediate', 'confirmed', 'expert'];

function trim(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateOfferDto {
  @ApiProperty({ minLength: 5, maxLength: 120 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(5, 120)
  name!: string;

  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minBudget!: number;

  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxBudget!: number;

  @ApiPropertyOptional({ default: 'XOF', maxLength: 3 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(3, 3)
  currency = 'XOF';

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @MaxLength(5000)
  description?: string;
}

export class UpdateOfferDto {
  @ApiPropertyOptional({ minLength: 5, maxLength: 120 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(5, 120)
  name?: string;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minBudget?: number;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxBudget?: number;

  @ApiPropertyOptional({ maxLength: 3 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(3, 3)
  currency?: string;

  @ApiPropertyOptional({ maxLength: 5000, nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === null ? null : trim(value)))
  @IsString()
  @MaxLength(5000)
  description?: string | null;
}

export class CreateTaskDto {
  @ApiProperty({ minLength: 5, maxLength: 120 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(5, 120)
  name!: string;

  @ApiProperty({ minLength: 30, maxLength: 5000 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(30, 5000)
  description!: string;

  @ApiProperty({ format: 'date-time' })
  @IsDateString()
  deadline!: string;

  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minBudget!: number;

  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxBudget!: number;

  @ApiProperty({ enum: TASK_LEVELS })
  @IsIn(TASK_LEVELS)
  requiredLevel!: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(32767)
  placesCount = 1;
}

export class UpdateTaskDto {
  @ApiPropertyOptional({ minLength: 5, maxLength: 120 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(5, 120)
  name?: string;

  @ApiPropertyOptional({ minLength: 30, maxLength: 5000 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(30, 5000)
  description?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  deadline?: string;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minBudget?: number;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxBudget?: number;

  @ApiPropertyOptional({ enum: TASK_LEVELS })
  @IsOptional()
  @IsIn(TASK_LEVELS)
  requiredLevel?: string;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(32767)
  placesCount?: number;
}

export class ReplaceTaskSkillsDto {
  @ApiProperty({ type: [String], minItems: 1, maxItems: 8 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @IsUUID('4', { each: true })
  skillIds!: string[];
}

export class ListOffersQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class ListOpenTasksQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 10;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(({ value }) => trim(value))
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @Transform(({ value }) => parseSkillIds(value))
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  skillIds: string[] = [];
}

function parseSkillIds(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  return typeof value === 'string' && value.length > 0 ? value.split(',') : [];
}
