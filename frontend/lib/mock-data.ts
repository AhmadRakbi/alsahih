import { PaginatedResponse, ReportConfig, ResourceConfig } from '@/lib/types';

function sampleValue(key: string, index: number) {
  const map: Record<string, string | number> = {
    documentNo: `DOC-${1000 + index}`,
    tripDate: '2026-04-04',
    documentDate: '2026-04-04',
    postingDate: '2026-04-04',
    fullName: `سجل تجريبي ${index + 1}`,
    username: `user${index + 1}`,
    email: `user${index + 1}@example.com`,
    name: `سجل ${index + 1}`,
    code: `CODE-${index + 1}`,
    mobile: `09${index}000000`,
    phone: `09${index}000000`,
    address: 'بيانات تجريبية لعرض الواجهة',
    vehicleId: `سيارة ${index + 1}`,
    customerId: `عميل ${index + 1}`,
    supplierId: `مورد ${index + 1}`,
    storageLocationId: `مستودع ${index + 1}`,
    sourceLocationId: `موقع مصدر ${index + 1}`,
    destinationLocationId: `موقع وجهة ${index + 1}`,
    cashHolderId: `حافظة نقدية ${index + 1}`,
    paymentMethodId: `طريقة دفع ${index + 1}`,
    sourceSalesInvoiceId: `فاتورة ${index + 1}`,
    distributionTripId: `رحلة ${index + 1}`,
    productId: `مادة ${index + 1}`,
    unitId: `وحدة ${index + 1}`,
    reasonCodeId: `سبب ${index + 1}`,
    transferPurpose: index % 2 === 0 ? 'VEHICLE_LOAD' : 'GENERAL_TRANSFER',
    operatorType: index % 2 === 0 ? 'SALES_REP' : 'DRIVER',
    holderType: index % 2 === 0 ? 'CASHBOX' : 'VEHICLE',
    locationType: index % 2 === 0 ? 'WAREHOUSE' : 'VEHICLE',
    paymentMode: index % 2 === 0 ? 'CASH' : 'MIXED',
    defaultSalePrice: 1200 + index * 50,
    creditLimit: 50000 + index * 1000,
    totalAmount: 15000 + index * 1200,
    expectedCashAmount: 8000 + index * 500,
    actualCashAmount: 7800 + index * 500,
    plateNo: `SY-${index + 100}`,
  };

  if (key in map) {
    return map[key];
  }

  if (key.toLowerCase().includes('status')) {
    return index % 3 === 0 ? 'APPROVED' : index % 2 === 0 ? 'DRAFT' : 'ACTIVE';
  }

  return `قيمة ${index + 1}`;
}

export function buildMockList(config: ResourceConfig): PaginatedResponse<Record<string, unknown>> {
  const data = Array.from({ length: 8 }).map((_, index) => {
    const row: Record<string, unknown> = {
      id: `${config.key}-${index + 1}`,
      status:
        config.type === 'transaction'
          ? index % 3 === 0
            ? 'APPROVED'
            : index % 2 === 0
              ? 'SUBMITTED'
              : 'DRAFT'
          : index % 2 === 0
            ? 'ACTIVE'
            : 'INACTIVE',
      isActive: index % 2 === 0 ? 'ACTIVE' : 'INACTIVE',
      paymentStatus: index % 3 === 0 ? 'PAID' : index % 2 === 0 ? 'PARTIAL' : 'UNPAID',
    };

    for (const column of config.columns) {
      row[column.key] = sampleValue(column.key, index);
    }

    for (const field of config.fields) {
      if (!(field.name in row)) {
        row[field.name] = sampleValue(field.name, index);
      }
    }

    return row;
  });

  return {
    data,
    meta: {
      page: 1,
      pageSize: 10,
      total: data.length,
      pageCount: 1,
    },
  };
}

export function buildMockReportRows(report: ReportConfig) {
  return Array.from({ length: 8 }).map((_, index) => {
    const row: Record<string, unknown> = {};

    for (const column of report.columns) {
      row[column.key] = sampleValue(column.key, index);
    }

    return row;
  });
}
