import { normalizeEmail, normalizeText } from './normalization';

describe('US-03 normalization', () => {
  it('Given a number, When normalizing text, Then the value is unchanged', () => {
    const value = 42;

    const result = normalizeText(value);

    expect(result).toBe(42);
  });

  it('Given null, When normalizing email, Then the value is unchanged', () => {
    const value = null;

    const result = normalizeEmail(value);

    expect(result).toBeNull();
  });
});
