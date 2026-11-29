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

describe('LoginDto', () => {
  it('accepte un payload valide et normalise l’email', async () => {
    const { dto, errors } = await validatePayload(validPayload);

    expect(errors).toHaveLength(0);
    expect(dto.email).toBe('aicha.houngbo@example.com');
    expect(dto.password).toBe(validPayload.password);
  });

  it('refuse un champ inconnu', async () => {
    const { errors } = await validatePayload({
      ...validPayload,
      role: 'admin',
    });

    expect(errors.some((error) => error.property === 'role')).toBe(true);
  });

  it('refuse un mot de passe vide', async () => {
    const { errors } = await validatePayload({
      ...validPayload,
      password: '',
    });

    expect(errors.some((error) => error.property === 'password')).toBe(true);
  });

  it('refuse un email invalide', async () => {
    const { errors } = await validatePayload({
      ...validPayload,
      email: 'pas-un-email',
    });

    expect(errors.some((error) => error.property === 'email')).toBe(true);
  });
});
