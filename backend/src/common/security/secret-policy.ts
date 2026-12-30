type StrongSecretOptions = {
  envName: string;
  minLength: number;
  disallowedValues?: string[];
};

const DEFAULT_DISALLOWED_VALUES = new Set(
  [
    'change-me',
    'changeme',
    'password',
    'admin',
    'admin123',
    '123456',
    '12345678',
    'qwerty',
    'default',
    'change-this-manager-password',
    'change-this-profit-password',
  ].map((value) => value.toLowerCase()),
);

export function assertStrongSecret(value: string | undefined, options: StrongSecretOptions) {
  const normalized = (value ?? '').trim();

  if (!normalized) {
    throw new Error(
      `[security] Missing required secret "${options.envName}". Configure a strong value in backend .env.`,
    );
  }

  if (normalized.length < options.minLength) {
    throw new Error(
      `[security] "${options.envName}" is too short (minimum ${options.minLength} characters).`,
    );
  }

  const disallowed = new Set(DEFAULT_DISALLOWED_VALUES);
  for (const blockedValue of options.disallowedValues ?? []) {
    disallowed.add(blockedValue.toLowerCase());
  }

  if (disallowed.has(normalized.toLowerCase())) {
    throw new Error(
      `[security] "${options.envName}" uses a weak/default value. Replace it with a unique secret.`,
    );
  }

  if (!hasEnoughCharacterDiversity(normalized)) {
    throw new Error(
      `[security] "${options.envName}" must include at least 3 of: uppercase, lowercase, numbers, symbols.`,
    );
  }

  return normalized;
}

function hasEnoughCharacterDiversity(value: string) {
  const categories = [
    /[a-z]/.test(value),
    /[A-Z]/.test(value),
    /\d/.test(value),
    /[^A-Za-z0-9]/.test(value),
  ].filter(Boolean).length;

  return categories >= 3;
}
