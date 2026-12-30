import { masterResources } from '@/lib/master-resources';
import { operationalResources } from '@/lib/operational-resources';
import { transactionResources } from '@/lib/transaction-resources';

export const resources = [...masterResources, ...transactionResources, ...operationalResources];

export function getResourceBySegment(
  section: 'master' | 'transactions' | 'operations',
  resourceKey: string,
) {
  const list =
    section === 'master'
      ? masterResources
      : section === 'transactions'
        ? transactionResources
        : operationalResources;
  return list.find((item) => item.key === resourceKey);
}
