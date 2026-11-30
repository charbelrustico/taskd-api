import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LoginDto } from './login.dto';

const validPayload = {
  email: '  Aicha.Houngbo@Example.COM  ',
  password: 'Motdepasse2026',
};

async function validatePayload(payload: Record<string, unknown>) {
  const dto = plainToInstance(LoginDto, payload);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  return { dto, errors };
}

describe('US-05 LoginDto validation', () => {
  it('Given a valid login payload, When validating it, Then no error is returned', async () => {
    const payload = { ...validPayload };

    const { errors } = await validatePayload(payload);

    expect(errors).toHaveLength(0);
  });

  it('Given a valid login payload, When validating it, Then the email is normalized', async () => {
    const payload = { ...validPayload };

    const { dto } = await validatePayload(payload);

    expect(dto.email).toBe('aicha.houngbo@example.com');
  });

  it('Given a valid login payload, When validating it, Then the password is preserved', async () => {
    const payload = { ...validPayload };

    const { dto } = await validatePayload(payload);

    expect(dto.password).toBe(validPayload.password);
  });

  it('Given an unknown field, When validating the payload, Then the field is rejected', async () => {
    const payload = { ...validPayload, role: 'admin' };

    const { errors } = await validatePayload(payload);

    expect(errors.some((error) => error.property === 'role')).toBe(true);
  });

  it('Given an empty password, When validating the payload, Then the password is rejected', async () => {
    const payload = { ...validPayload, password: '' };

    const { errors } = await validatePayload(payload);

    expect(errors.some((error) => error.property === 'password')).toBe(true);
  });

  it('Given an invalid email, When validating the payload, Then the email is rejected', async () => {
    const payload = { ...validPayload, email: 'pas-un-email' };

    const { errors } = await validatePayload(payload);

    expect(errors.some((error) => error.property === 'email')).toBe(true);
  });
});
