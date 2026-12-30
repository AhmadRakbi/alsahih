export function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

export function toOptionalDate(value?: string | Date | null): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null || value === '') {
    return null;
  }

  return toDate(value);
}
