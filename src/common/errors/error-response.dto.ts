import { ApiProperty } from '@nestjs/swagger';
import type { ApiResponseOptions } from '@nestjs/swagger';

export class FieldErrorDto {
  @ApiProperty({ example: 'MIN_LENGTH' })
  code!: string;

  @ApiProperty({
    required: false,
    type: Object,
    example: { min: 2 },
  })
  params?: Record<string, string | number | boolean>;
}

export class ApiErrorResponseDto {
  @ApiProperty({ example: 400 })
  statusCode!: number;

  @ApiProperty({ example: 'VALIDATION_ERROR' })
  code!: string;

  @ApiProperty({ example: 'Request validation failed' })
  message!: string;

  @ApiProperty({
    type: () => FieldErrorDto,
    additionalProperties: true,
    example: {
      lastName: { code: 'MIN_LENGTH', params: { min: 2 } },
    },
  })
  fieldErrors!: Record<string, FieldErrorDto>;

  @ApiProperty({ type: Object, example: {} })
  details!: Record<string, unknown>;

  @ApiProperty({
    nullable: true,
    type: Number,
    example: 600,
    description: 'Renseigné uniquement pour 423 ACCOUNT_LOCKED.',
  })
  retryAfterSeconds!: number | null;

  @ApiProperty({ example: '9f1c4d8e-3a02-4d6b-9f54-2f2f2f2f2f2f' })
  requestId!: string;
}

function errorResponse(
  status: number,
  description: string,
): ApiResponseOptions {
  return {
    status,
    description,
    type: ApiErrorResponseDto,
  };
}

export const BAD_REQUEST_RESPONSE = errorResponse(
  400,
  'Requête invalide ou validation échouée',
);
export const UNAUTHORIZED_RESPONSE = errorResponse(
  401,
  'Session absente, expirée ou identifiants invalides',
);
export const FORBIDDEN_RESPONSE = errorResponse(
  403,
  'Accès refusé ou compte suspendu',
);
export const NOT_FOUND_RESPONSE = errorResponse(404, 'Ressource introuvable');
export const CONFLICT_RESPONSE = errorResponse(
  409,
  'Conflit avec l’état courant',
);
export const LOCKED_RESPONSE = errorResponse(
  423,
  'Compte temporairement verrouillé',
);
export const INTERNAL_ERROR_RESPONSE = errorResponse(
  500,
  'Erreur interne sans détail technique',
);
