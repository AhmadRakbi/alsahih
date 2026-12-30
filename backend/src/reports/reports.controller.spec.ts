import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

describe('ReportsController (integration)', () => {
  let app: INestApplication;

  const reportsServiceMock = {
    inventoryBalances: jest.fn(),
    stockLedger: jest.fn(),
    quantityAlerts: jest.fn(),
    materialFilters: jest.fn(),
    updateQuantityAlertThreshold: jest.fn(),
    customerBalances: jest.fn(),
    supplierBalances: jest.fn(),
    cashBalances: jest.fn(),
    vehicleCustodyBalances: jest.fn(),
    tripSummary: jest.fn(),
    salesSummary: jest.fn(),
    receiptsSummary: jest.fn(),
    vehicleSettlementsSummary: jest.fn(),
    profitSummary: jest.fn(),
    financialOverview: jest.fn(),
    dashboardSummary: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ReportsController],
      providers: [
        {
          provide: ReportsService,
          useValue: reportsServiceMock,
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('forwards sales summary date filters to service', async () => {
    reportsServiceMock.salesSummary.mockResolvedValue({ data: [], totals: {} });

    await request(app.getHttpServer())
      .get('/reports/sales-summary')
      .query({
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
        compareDateFrom: '2025-12-01',
        compareDateTo: '2025-12-31',
      })
      .expect(200);

    expect(reportsServiceMock.salesSummary).toHaveBeenCalledWith(
      expect.objectContaining({
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
        compareDateFrom: '2025-12-01',
        compareDateTo: '2025-12-31',
      }),
    );
  });

  it('forwards profit header password and date filters to service', async () => {
    reportsServiceMock.profitSummary.mockResolvedValue({ metrics: {} });

    await request(app.getHttpServer())
      .get('/reports/profit-summary')
      .set('x-profit-password', 'ProfitPass#2026')
      .query({
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
      })
      .expect(200);

    expect(reportsServiceMock.profitSummary).toHaveBeenCalledWith(
      'ProfitPass#2026',
      expect.objectContaining({
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
      }),
    );
  });

  it('forwards dashboard summary date filters to service', async () => {
    reportsServiceMock.dashboardSummary.mockResolvedValue({ counts: {}, totals: {} });

    await request(app.getHttpServer())
      .get('/reports/dashboard-summary')
      .query({
        dateFrom: '2026-04-01',
        dateTo: '2026-04-18',
      })
      .expect(200);

    expect(reportsServiceMock.dashboardSummary).toHaveBeenCalledWith(
      expect.objectContaining({
        dateFrom: '2026-04-01',
        dateTo: '2026-04-18',
      }),
    );
  });

  it('forwards trip summary date filters to service', async () => {
    reportsServiceMock.tripSummary.mockResolvedValue({ data: [], totals: {} });

    await request(app.getHttpServer())
      .get('/reports/trip-summary')
      .query({
        dateFrom: '2026-04-01',
        dateTo: '2026-04-18',
      })
      .expect(200);

    expect(reportsServiceMock.tripSummary).toHaveBeenCalledWith(
      expect.objectContaining({
        dateFrom: '2026-04-01',
        dateTo: '2026-04-18',
      }),
    );
  });

  it('forwards quantity alerts filters to service', async () => {
    reportsServiceMock.quantityAlerts.mockResolvedValue({ data: [], totals: {} });

    await request(app.getHttpServer())
      .get('/reports/quantity-alerts')
      .query({
        q: 'سكر',
        storageLocationId: '550e8400-e29b-41d4-a716-446655440000',
      })
      .expect(200);

    expect(reportsServiceMock.quantityAlerts).toHaveBeenCalledWith(
      expect.objectContaining({
        q: 'سكر',
        storageLocationId: '550e8400-e29b-41d4-a716-446655440000',
      }),
    );
  });

  it('forwards customer balances filters to service', async () => {
    reportsServiceMock.customerBalances.mockResolvedValue({ data: [], totals: {} });

    await request(app.getHttpServer())
      .get('/reports/customer-balances')
      .query({
        customerId: '550e8400-e29b-41d4-a716-446655440001',
        q: 'الريان',
      })
      .expect(200);

    expect(reportsServiceMock.customerBalances).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: '550e8400-e29b-41d4-a716-446655440001',
        q: 'الريان',
      }),
    );
  });

  it('forwards supplier balances filters to service', async () => {
    reportsServiceMock.supplierBalances.mockResolvedValue({ data: [], totals: {} });

    await request(app.getHttpServer())
      .get('/reports/supplier-balances')
      .query({
        supplierId: '550e8400-e29b-41d4-a716-446655440002',
        q: 'المورد الذهبي',
      })
      .expect(200);

    expect(reportsServiceMock.supplierBalances).toHaveBeenCalledWith(
      expect.objectContaining({
        supplierId: '550e8400-e29b-41d4-a716-446655440002',
        q: 'المورد الذهبي',
      }),
    );
  });

  it('calls cash balances service without filters', async () => {
    reportsServiceMock.cashBalances.mockResolvedValue({ data: [], totals: {} });

    await request(app.getHttpServer()).get('/reports/cash-balances').expect(200);

    expect(reportsServiceMock.cashBalances).toHaveBeenCalledTimes(1);
  });
});
