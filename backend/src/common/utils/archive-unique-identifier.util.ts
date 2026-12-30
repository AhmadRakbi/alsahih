import { randomUUID } from 'crypto';

type ArchiveDelegate = {
  findMany(args: any): Promise<Array<Record<string, any>>>;
  update(args: any): Promise<unknown>;
};

type UniqueIdentifier = {
  field: string;
  value?: string | null;
  maxLength: number;
};

export function archiveUniqueIdentifier(value: string, maxLength: number) {
  const suffix = `__deleted__${randomUUID().slice(0, 12)}`;
  return `${value.slice(0, Math.max(1, maxLength - suffix.length))}${suffix}`;
}

export async function archiveDeletedUniqueIdentifiers(
  delegate: ArchiveDelegate,
  identifiers: UniqueIdentifier[],
) {
  const activeIdentifiers = identifiers
    .map((identifier) => ({
      ...identifier,
      value: identifier.value?.trim(),
    }))
    .filter((identifier): identifier is UniqueIdentifier & { value: string } =>
      Boolean(identifier.value),
    );

  if (activeIdentifiers.length === 0) {
    return;
  }

  const deletedMatches = await delegate.findMany({
    where: {
      deletedAt: { not: null },
      OR: activeIdentifiers.map((identifier) => ({ [identifier.field]: identifier.value })),
    },
    select: {
      id: true,
      ...Object.fromEntries(activeIdentifiers.map((identifier) => [identifier.field, true])),
    },
  });

  for (const item of deletedMatches) {
    const data = Object.fromEntries(
      activeIdentifiers
        .filter((identifier) => item[identifier.field])
        .map((identifier) => [
          identifier.field,
          archiveUniqueIdentifier(item[identifier.field] as string, identifier.maxLength),
        ]),
    );

    if (Object.keys(data).length === 0) {
      continue;
    }

    await delegate.update({
      where: { id: item.id },
      data,
    });
  }
}
