import { assertStrongSecret } from './secret-policy';

describe('assertStrongSecret', () => {
  it('accepts a strong secret and returns its normalized value', () => {
    const value = assertStrongSecret('  Sup3r$ecureSecretValue  ', {
      envName: 'JWT_SECRET',
      minLength: 12,
    });

    expect(value).toBe('Sup3r$ecureSecretValue');
  });

  it('rejects missing secrets', () => {
    expect(() =>
      assertStrongSecret('', {
        envName: 'JWT_SECRET',
        minLength: 12,
      }),
    ).toThrow('Missing required secret');
  });

  it('rejects short secrets', () => {
    expect(() =>
      assertStrongSecret('Ab1$', {
        envName: 'JWT_SECRET',
        minLength: 12,
      }),
    ).toThrow('too short');
  });

  it('rejects default/weak values', () => {
    expect(() =>
      assertStrongSecret('change-this-profit-password', {
        envName: 'JWT_SECRET',
        minLength: 12,
      }),
    ).toThrow('weak/default value');
  });

  it('rejects secrets with low character diversity', () => {
    expect(() =>
      assertStrongSecret('alllowercaseletters', {
        envName: 'JWT_SECRET',
        minLength: 12,
      }),
    ).toThrow('must include at least 3');
  });
});
