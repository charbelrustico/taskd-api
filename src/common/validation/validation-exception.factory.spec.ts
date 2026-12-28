import type { ValidationError } from 'class-validator';
import { FieldErrorCode } from '../errors/error-codes';
import { validationExceptionFactory } from './validation-exception.factory';

describe('US-05 validationExceptionFactory', () => {
  it('Given a required constraint, When mapping errors, Then a 400 validation error is returned', () => {
    const errors: ValidationError[] = [
      {
        property: 'email',
        constraints: { isNotEmpty: 'email should not be empty' },
      },
    ];

    const ex = validationExceptionFactory(errors);

    expect(ex.getStatus()).toBe(400);
  });

  it('Given an undefined value with other constraints, When mapping errors, Then REQUIRED is used', () => {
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

  it('Given a password matches constraint, When mapping errors, Then PASSWORD_TOO_WEAK is used', () => {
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

  it('Given an acceptCgu equals constraint, When mapping errors, Then MUST_BE_TRUE is used', () => {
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

  it('Given an isLength min message, When mapping errors, Then MIN_LENGTH with min param is returned', () => {
    const errors: ValidationError[] = [
      {
        property: 'name',
        value: 'a',
        constraints: {
          isLength: 'name must be longer than or equal to 2 characters',
        },
      },
    ];

    const ex = validationExceptionFactory(errors);

    expect(ex.fieldErrors.name).toEqual({
      code: FieldErrorCode.MIN_LENGTH,
      params: { min: 2 },
    });
  });

  it('Given an isLength max message, When mapping errors, Then MAX_LENGTH with max param is returned', () => {
    const errors: ValidationError[] = [
      {
        property: 'name',
        value: 'toolong',
        constraints: {
          isLength: 'name must be shorter than or equal to 10 characters',
        },
      },
    ];

    const ex = validationExceptionFactory(errors);

    expect(ex.fieldErrors.name).toEqual({
      code: FieldErrorCode.MAX_LENGTH,
      params: { max: 10 },
    });
  });

  it('Given an isLength message without number, When mapping errors, Then INVALID_LENGTH is returned', () => {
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

  it('Given a minLength message with number, When mapping errors, Then MIN_LENGTH is returned', () => {
    const errors: ValidationError[] = [
      {
        property: 'a',
        value: 'x',
        constraints: { minLength: 'must be at least 3 chars' },
      },
    ];

    const ex = validationExceptionFactory(errors);

    expect(ex.fieldErrors.a).toEqual({
      code: FieldErrorCode.MIN_LENGTH,
      params: { min: 3 },
    });
  });

  it('Given a maxLength message with number, When mapping errors, Then MAX_LENGTH is returned', () => {
    const errors: ValidationError[] = [
      {
        property: 'b',
        value: 'xxxxxxxxxxx',
        constraints: { maxLength: 'must be at most 5 chars' },
      },
    ];

    const ex = validationExceptionFactory(errors);

    expect(ex.fieldErrors.b).toEqual({
      code: FieldErrorCode.MAX_LENGTH,
      params: { max: 5 },
    });
  });

  it('Given minLength and maxLength without numbers, When mapping errors, Then base codes are returned', () => {
    const errors: ValidationError[] = [
      { property: 'a', value: 'x', constraints: { minLength: 'too short' } },
      { property: 'b', value: 'x', constraints: { maxLength: 'too long' } },
    ];

    const ex = validationExceptionFactory(errors);

    expect(ex.fieldErrors).toEqual({
      a: { code: FieldErrorCode.MIN_LENGTH },
      b: { code: FieldErrorCode.MAX_LENGTH },
    });
  });

  it('Given a min message with number, When mapping errors, Then MIN with min param is returned', () => {
    const errors: ValidationError[] = [
      {
        property: 'age',
        value: 0,
        constraints: { min: 'age must not be less than 1' },
      },
    ];

    const ex = validationExceptionFactory(errors);

    expect(ex.fieldErrors.age).toEqual({
      code: FieldErrorCode.MIN,
      params: { min: 1 },
    });
  });

  it('Given a max message with number, When mapping errors, Then MAX with max param is returned', () => {
    const errors: ValidationError[] = [
      {
        property: 'count',
        value: 99,
        constraints: { max: 'count must not be more than 10' },
      },
    ];

    const ex = validationExceptionFactory(errors);

    expect(ex.fieldErrors.count).toEqual({
      code: FieldErrorCode.MAX,
      params: { max: 10 },
    });
  });

  it('Given min and max without numbers, When mapping errors, Then base codes are returned', () => {
    const errors: ValidationError[] = [
      { property: 'age', value: 0, constraints: { min: 'too small' } },
      { property: 'count', value: 99, constraints: { max: 'too big' } },
    ];

    const ex = validationExceptionFactory(errors);

    expect(ex.fieldErrors).toEqual({
      age: { code: FieldErrorCode.MIN },
      count: { code: FieldErrorCode.MAX },
    });
  });

  it('Given an isPositive constraint, When mapping errors, Then MIN 1 is returned', () => {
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

  it('Given an empty constraints object, When mapping errors, Then no field error is set', () => {
    const errors: ValidationError[] = [
      { property: 'x', value: 'y', constraints: {} },
    ];

    const ex = validationExceptionFactory(errors);

    expect(ex.fieldErrors.x).toBeUndefined();
  });

  it('Given nested validation errors, When mapping errors, Then dotted property is used', () => {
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

  it('Given duplicate field errors, When mapping errors, Then the first one is kept', () => {
    const errors: ValidationError[] = [
      { property: 'email', value: 'x', constraints: { isEmail: 'bad' } },
      { property: 'email', value: 'x', constraints: { isString: 'bad' } },
    ];

    const ex = validationExceptionFactory(errors);

    expect(ex.fieldErrors.email).toEqual({
      code: FieldErrorCode.INVALID_FORMAT,
    });
  });

  it('Given an unknown constraint key, When mapping errors, Then INVALID_VALUE is returned', () => {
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

  it('Given undefined children, When mapping errors, Then constraints are still mapped', () => {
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
