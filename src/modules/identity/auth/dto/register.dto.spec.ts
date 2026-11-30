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

describe('US-03 RegisterDto common rules', () => {
  it('Given a valid registration payload, When validating it, Then no error is returned', async () => {
    const payload = { ...validPayload };

    const { errors } = await validatePayload(payload);

    expect(errors).toHaveLength(0);
  });

  it('Given a padded last name, When validating the payload, Then the last name is trimmed', async () => {
    const payload = { ...validPayload };

    const { dto } = await validatePayload(payload);

    expect(dto.lastName).toBe('Houngbo');
  });

  it('Given a first name with inner spaces, When validating the payload, Then the first name is preserved', async () => {
    const payload = { ...validPayload };

    const { dto } = await validatePayload(payload);

    expect(dto.firstName).toBe('Aïcha Marie');
  });

  it('Given a mixed-case email, When validating the payload, Then the email is lowercased and trimmed', async () => {
    const payload = { ...validPayload };

    const { dto } = await validatePayload(payload);

    expect(dto.email).toBe('aicha.houngbo@example.com');
  });

  it('Given acceptCgu set to false, When validating the payload, Then acceptCgu is rejected', async () => {
    const payload = { ...validPayload, acceptCgu: false };

    const { errors } = await validatePayload(payload);

    expect(errors.some((error) => error.property === 'acceptCgu')).toBe(true);
  });

  it('Given an unknown field, When validating the payload, Then the field is rejected', async () => {
    const payload = { ...validPayload, id: 'forged' };

    const { errors } = await validatePayload(payload);

    expect(errors.some((error) => error.property === 'id')).toBe(true);
  });

  it('Given a phone number without the +229 prefix, When validating the payload, Then the phone number is rejected', async () => {
    const payload = { ...validPayload, phoneNumber: '0197123456' };

    const { errors } = await validatePayload(payload);

    expect(errors.some((error) => error.property === 'phoneNumber')).toBe(true);
  });

  it('Given a password without a digit, When validating the payload, Then the password is rejected', async () => {
    const payload = { ...validPayload, password: 'Motdepasse' };

    const { errors } = await validatePayload(payload);

    expect(errors.some((error) => error.property === 'password')).toBe(true);
  });
});

describe('US-04 RegisterDto roles', () => {
  it('Given the delegator role, When validating the payload, Then no error is returned', async () => {
    const payload = { ...validPayload, role: 'delegator' };

    const { errors } = await validatePayload(payload);

    expect(errors).toHaveLength(0);
  });

  it('Given the collaborator role, When validating the payload, Then no error is returned', async () => {
    const payload = { ...validPayload, role: 'collaborator' };

    const { errors } = await validatePayload(payload);

    expect(errors).toHaveLength(0);
  });

  it('Given the both role, When validating the payload, Then the role is preserved', async () => {
    const payload = { ...validPayload, role: 'both' };

    const { dto } = await validatePayload(payload);

    expect(dto.role).toBe('both');
  });

  it('Given an unknown role, When validating the payload, Then the role is rejected', async () => {
    const payload = { ...validPayload, role: 'admin' };

    const { errors } = await validatePayload(payload);

    expect(errors.some((error) => error.property === 'role')).toBe(true);
  });
});
