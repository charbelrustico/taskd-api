import type { ValidationError } from 'class-validator';
import { ErrorCode, FieldErrorCode } from '../errors/error-codes';
import { validationExceptionFactory } from './validation-exception.factory';

describe('validationExceptionFactory', () => {
  it('maps a required constraint', () => {
    const errors: ValidationError[] = [
      {
        property: 'email',
        constraints: { isNotEmpty: 'email should not be empty' },
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.getStatus()).toBe(400);
    expect(ex).toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      fieldErrors: { email: { code: FieldErrorCode.REQUIRED } },
    });
  });

  it('returns REQUIRED when value is undefined even if other constraints exist', () => {
    const errors: ValidationError[] = [
      {
        property: 'age',
        value: undefined,
        constraints: { isInt: 'must be int' },
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.age).toEqual({ code: FieldErrorCode.REQUIRED });
  });

  it('maps password matches to PASSWORD_TOO_WEAK', () => {
    const errors: ValidationError[] = [
      {
        property: 'password',
        value: 'weak',
        constraints: { matches: 'password too weak' },
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.password).toEqual({
      code: FieldErrorCode.PASSWORD_TOO_WEAK,
      params: { rule: 'complexity' },
    });
  });

  it('maps acceptCgu equals to MUST_BE_TRUE', () => {
    const errors: ValidationError[] = [
      {
        property: 'acceptCgu',
        value: false,
        constraints: { equals: 'must be true' },
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.acceptCgu).toEqual({
      code: FieldErrorCode.MUST_BE_TRUE,
    });
  });

  it('maps isLength min and max from message', () => {
    const minErr: ValidationError[] = [
      {
        property: 'name',
        value: 'a',
        constraints: {
          isLength: 'name must be longer than or equal to 2 characters',
        },
      },
    ];
    const maxErr: ValidationError[] = [
      {
        property: 'name',
        value: 'toolong',
        constraints: {
          isLength: 'name must be shorter than or equal to 10 characters',
        },
      },
    ];
    expect(validationExceptionFactory(minErr).fieldErrors.name).toEqual({
      code: FieldErrorCode.MIN_LENGTH,
      params: { min: 2 },
    });
    expect(validationExceptionFactory(maxErr).fieldErrors.name).toEqual({
      code: FieldErrorCode.MAX_LENGTH,
      params: { max: 10 },
    });
  });

  it('maps isLength without number to base code', () => {
    const errors: ValidationError[] = [
      {
        property: 'name',
        value: 'x',
        constraints: { isLength: 'bad length' },
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.name).toEqual({
      code: FieldErrorCode.INVALID_LENGTH,
    });
  });

  it('maps minLength/maxLength with number', () => {
    const errors: ValidationError[] = [
      {
        property: 'a',
        value: 'x',
        constraints: { minLength: 'must be at least 3 chars' },
      },
      {
        property: 'b',
        value: 'xxxxxxxxxxx',
        constraints: { maxLength: 'must be at most 5 chars' },
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.a).toEqual({
      code: FieldErrorCode.MIN_LENGTH,
      params: { min: 3 },
    });
    expect(ex.fieldErrors.b).toEqual({
      code: FieldErrorCode.MAX_LENGTH,
      params: { max: 5 },
    });
  });

  it('maps minLength/maxLength without number to base code', () => {
    const errors: ValidationError[] = [
      {
        property: 'a',
        value: 'x',
        constraints: { minLength: 'too short' },
      },
      {
        property: 'b',
        value: 'x',
        constraints: { maxLength: 'too long' },
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.a).toEqual({ code: FieldErrorCode.MIN_LENGTH });
    expect(ex.fieldErrors.b).toEqual({ code: FieldErrorCode.MAX_LENGTH });
  });

  it('maps min/max with number', () => {
    const errors: ValidationError[] = [
      {
        property: 'age',
        value: 0,
        constraints: { min: 'age must not be less than 1' },
      },
      {
        property: 'count',
        value: 99,
        constraints: { max: 'count must not be more than 10' },
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.age).toEqual({
      code: FieldErrorCode.MIN,
      params: { min: 1 },
    });
    expect(ex.fieldErrors.count).toEqual({
      code: FieldErrorCode.MAX,
      params: { max: 10 },
    });
  });

  it('maps min/max without number to base code', () => {
    const errors: ValidationError[] = [
      { property: 'age', value: 0, constraints: { min: 'too small' } },
      { property: 'count', value: 99, constraints: { max: 'too big' } },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.age).toEqual({ code: FieldErrorCode.MIN });
    expect(ex.fieldErrors.count).toEqual({ code: FieldErrorCode.MAX });
  });

  it('maps isPositive to MIN 1', () => {
    const errors: ValidationError[] = [
      {
        property: 'n',
        value: 0,
        constraints: { isPositive: 'must be positive' },
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.n).toEqual({
      code: FieldErrorCode.MIN,
      params: { min: 1 },
    });
  });

  it('returns null-mapped constraint when constraints object is empty (falls back to no key)', () => {
    const errors: ValidationError[] = [
      { property: 'x', value: 'y', constraints: {} },
    ];
    const ex = validationExceptionFactory(errors);
    // no constraint key -> mapConstraint returns null, so field not set
    expect(ex.fieldErrors.x).toBeUndefined();
  });

  it('returns null when error has no constraints (nested container)', () => {
    const errors: ValidationError[] = [
      {
        property: 'parent',
        children: [
          {
            property: 'child',
            value: 'bad',
            constraints: { isString: 'must be string' },
          },
        ],
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors['parent.child']).toEqual({
      code: FieldErrorCode.INVALID_TYPE,
    });
  });

  it('does not overwrite an already-set field error', () => {
    const errors: ValidationError[] = [
      { property: 'email', value: 'x', constraints: { isEmail: 'bad' } },
      { property: 'email', value: 'x', constraints: { isString: 'bad' } },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.email).toEqual({
      code: FieldErrorCode.INVALID_FORMAT,
    });
  });

  it('uses first unknown constraint key when not in priority list', () => {
    const errors: ValidationError[] = [
      {
        property: 'x',
        value: 'y',
        constraints: { customThing: 'nope' },
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.x).toEqual({ code: FieldErrorCode.INVALID_VALUE });
  });

  it('handles node with undefined children gracefully', () => {
    const errors: ValidationError[] = [
      {
        property: 'name',
        value: 'x',
        constraints: { isString: 'no' },
        children: undefined,
      },
    ];
    const ex = validationExceptionFactory(errors);
    expect(ex.fieldErrors.name).toEqual({ code: FieldErrorCode.INVALID_TYPE });
  });
});
