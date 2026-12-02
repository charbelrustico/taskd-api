import type { ValidationError } from 'class-validator';
import { AppException } from '../errors/app.exception';
import type { AppFieldErrors } from '../errors/app.exception';
import { ErrorCode, FieldErrorCode } from '../errors/error-codes';

const CONSTRAINT_PRIORITY = [
  'isNotEmpty',
  'isDefined',
  'equals',
  'isEmail',
  'matches',
  'isIn',
  'isEnum',
  'isLength',
  'maxLength',
  'minLength',
  'min',
  'max',
  'isPositive',
  'isString',
  'isBoolean',
  'isNumber',
  'isInt',
  'isArray',
  'isObject',
  'whitelistValidation',
] as const;

const CONSTRAINT_CODES: Record<string, string> = {
  isNotEmpty: FieldErrorCode.REQUIRED,
  isDefined: FieldErrorCode.REQUIRED,
  equals: FieldErrorCode.INVALID_VALUE,
  isEmail: FieldErrorCode.INVALID_FORMAT,
  matches: FieldErrorCode.INVALID_FORMAT,
  isIn: FieldErrorCode.INVALID_ENUM,
  isEnum: FieldErrorCode.INVALID_ENUM,
  isLength: FieldErrorCode.INVALID_LENGTH,
  maxLength: FieldErrorCode.MAX_LENGTH,
  minLength: FieldErrorCode.MIN_LENGTH,
  min: FieldErrorCode.MIN,
  max: FieldErrorCode.MAX,
  isPositive: FieldErrorCode.MIN,
  isString: FieldErrorCode.INVALID_TYPE,
  isBoolean: FieldErrorCode.INVALID_TYPE,
  isNumber: FieldErrorCode.INVALID_TYPE,
  isInt: FieldErrorCode.INVALID_TYPE,
  isArray: FieldErrorCode.INVALID_TYPE,
  isObject: FieldErrorCode.INVALID_TYPE,
  whitelistValidation: FieldErrorCode.UNKNOWN_FIELD,
};

export function validationExceptionFactory(
  errors: ValidationError[],
): AppException {
  const fieldErrors: AppFieldErrors = {};

  for (const error of errors) {
    collectFieldErrors(error, '', fieldErrors);
  }

  return new AppException({
    statusCode: 400,
    code: ErrorCode.VALIDATION_ERROR,
    message: 'Request validation failed',
    fieldErrors,
  });
}

function collectFieldErrors(
  error: ValidationError,
  prefix: string,
  target: AppFieldErrors,
): void {
  const property = prefix ? `${prefix}.${error.property}` : error.property;

  if (error.constraints) {
    const fieldError = mapConstraint(property, error);
    if (fieldError && target[property] === undefined) {
      target[property] = fieldError;
    }
  }

  for (const child of error.children ?? []) {
    collectFieldErrors(child, property, target);
  }
}

function mapConstraint(
  property: string,
  error: ValidationError,
): { code: string; params?: Record<string, string | number | boolean> } | null {
  const constraints = error.constraints;

  if (!constraints) {
    return null;
  }

  if (error.value === undefined) {
    return { code: FieldErrorCode.REQUIRED };
  }

  const constraintKey =
    CONSTRAINT_PRIORITY.find((key) => constraints[key] !== undefined) ??
    Object.keys(constraints)[0];

  if (!constraintKey) {
    return null;
  }

  const message = constraints[constraintKey];
  const baseCode =
    CONSTRAINT_CODES[constraintKey] ?? FieldErrorCode.INVALID_VALUE;

  if (constraintKey === 'equals' && property === 'acceptCgu') {
    return { code: FieldErrorCode.MUST_BE_TRUE };
  }

  if (property === 'password' && constraintKey === 'matches') {
    return {
      code: FieldErrorCode.PASSWORD_TOO_WEAK,
      params: { rule: 'complexity' },
    };
  }

  if (constraintKey === 'isLength') {
    const number = extractNumber(message);
    if (number !== null) {
      const code = message.includes('shorter')
        ? FieldErrorCode.MAX_LENGTH
        : FieldErrorCode.MIN_LENGTH;

      return {
        code,
        params:
          code === FieldErrorCode.MAX_LENGTH
            ? { max: number }
            : { min: number },
      };
    }
  }

  if (constraintKey === 'minLength' || constraintKey === 'maxLength') {
    const number = extractNumber(message);
    if (number !== null) {
      return {
        code: baseCode,
        params:
          constraintKey === 'minLength' ? { min: number } : { max: number },
      };
    }
  }

  if (constraintKey === 'min' || constraintKey === 'max') {
    const number = extractNumber(message);
    if (number !== null) {
      return {
        code: baseCode,
        params: constraintKey === 'min' ? { min: number } : { max: number },
      };
    }
  }

  if (constraintKey === 'isPositive') {
    return { code: FieldErrorCode.MIN, params: { min: 1 } };
  }

  return { code: baseCode };
}

function extractNumber(message: string): number | null {
  const match = message.match(/(\d+)/);

  return match ? Number(match[1]) : null;
}
