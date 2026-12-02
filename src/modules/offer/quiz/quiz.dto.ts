import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

function trim(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class QuizOptionInputDto {
  @ApiProperty({ minLength: 1, maxLength: 250 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(1, 250)
  title!: string;

  @ApiProperty()
  @IsBoolean()
  isCorrect!: boolean;
}

export class QuizQuestionInputDto {
  @ApiProperty({ minLength: 10, maxLength: 500 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(10, 500)
  statement!: string;

  @ApiPropertyOptional({ minimum: 1, default: 60 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3600)
  durationSeconds = 60;

  @ApiProperty({ type: [QuizOptionInputDto], minItems: 2, maxItems: 6 })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => QuizOptionInputDto)
  options!: QuizOptionInputDto[];
}

export class SaveQuizDto {
  @ApiProperty({ minLength: 3, maxLength: 160 })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(3, 160)
  title!: string;

  @ApiProperty({ type: [QuizQuestionInputDto], minItems: 1, maxItems: 30 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => QuizQuestionInputDto)
  questions!: QuizQuestionInputDto[];
}

export class SubmitAnswerDto {
  @ApiProperty()
  @IsUUID('4')
  questionId!: string;

  @ApiProperty()
  @IsUUID('4')
  optionId!: string;
}
