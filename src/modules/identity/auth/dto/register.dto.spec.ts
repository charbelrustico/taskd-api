import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from './register.dto';

const validPayload = {
  lastName: '  Houngbo  ',
  firstName: 'Aïcha Marie',
  phoneNumber: '+2290197123456',
  email: 'Aicha.Houngbo@Example.COM',
  profession: 'Développeuse front-end',
  password: 'Motdepasse2026',
  acceptCgu: true,
  role: 'both',
};

async function validatePayload(payload: Record<string, unknown>) {
  const dto = plainToInstance(RegisterDto, payload);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  return { dto, errors };
}

describe('RegisterDto', () => {
  it('accepte un payload valide et normalise le texte', async () => {
    const { dto, errors } = await validatePayload(validPayload);

    expect(errors).toHaveLength(0);
    expect(dto.lastName).toBe('Houngbo');
    expect(dto.firstName).toBe('Aïcha Marie');
    expect(dto.email).toBe('aicha.houngbo@example.com');
    expect(dto.role).toBe('both');
  });

  it('accepte chaque rôle d’inscription', async () => {
    for (const role of ['delegator', 'collaborator', 'both']) {
      const { errors } = await validatePayload({ ...validPayload, role });

      expect(errors).toHaveLength(0);
    }
  });

  it('refuse un rôle inconnu', async () => {
    const { errors } = await validatePayload({
      ...validPayload,
      role: 'admin',
    });

    expect(errors.some((error) => error.property === 'role')).toBe(true);
  });

  it('refuse acceptCgu différent de true', async () => {
    const { errors } = await validatePayload({
      ...validPayload,
      acceptCgu: false,
    });

    expect(errors.some((error) => error.property === 'acceptCgu')).toBe(true);
  });

  it('refuse un champ inconnu', async () => {
    const { errors } = await validatePayload({ ...validPayload, id: 'forged' });

    expect(errors.some((error) => error.property === 'id')).toBe(true);
  });

  it('refuse un numéro sans préfixe +229', async () => {
    const { errors } = await validatePayload({
      ...validPayload,
      phoneNumber: '0197123456',
    });

    expect(errors.some((error) => error.property === 'phoneNumber')).toBe(true);
  });

  it('refuse un mot de passe sans chiffre', async () => {
    const { errors } = await validatePayload({
      ...validPayload,
      password: 'Motdepasse',
    });

    expect(errors.some((error) => error.property === 'password')).toBe(true);
  });
});
