import { BadRequestException } from '@nestjs/common';
import { ReportsService } from './reports.service';

function createPrismaMock() {
  return {
    salesInvoice: {
      aggregate: jest.fn(),
      count: jest.fn(),
    },
    salesReturnVoucher: {
      aggregate: jest.fn(),
    },
    purchaseInvoice: {
      aggregate: jest.fn(),
      count: jest.fn(),
    },
    expenseVoucher: {
      aggregate: jest.fn(),
    },
    vehicleSettlement: {
      aggregate: jest.fn(),
    },
  };
}

describe('ReportsService', () => {
  describe('date range helpers', () => {
    it('builds a valid normalized date range', () => {
      const service = new ReportsService({} as never, {} as never);
      const range = (service as any).resolveDateRange('2026-01-10', '2026-01-20') as {
        from?: Date;
        to?: Date;
      };

      expect(range.from).toBeInstanceOf(Date);
      expect(range.to).toBeInstanceOf(Date);
      expect(range.from?.getHours()).toBe(0);
      expect(range.to?.getHours()).toBe(23);
    });

    it('throws when dateFrom is after dateTo', () => {
      const service = new ReportsService({} as never, {} as never);

      expect(() => (service as any).resolveDateRange('2026-02-10', '2026-01-20')).toThrow(
        BadRequestException,
      );
    });
  });

  describe('comparison helper', () => {
    it('builds diff metrics with change percentages', () => {
      const service = new ReportsService({} as never, {} as never);
      const comparison = (service as any).buildComparisonBlock(
        { totalAmount: 1500, invoicesCount: 25 },
        { totalAmount: 1000, invoicesCount: 20 },
      ) as {
        metrics: Record<
          string,
          { current: number; previous: number; difference: number; changePercent: number | null }
        >;
      };

      expect(comparison.metrics.totalAmount.difference).toBe(500);
      expect(comparison.metrics.totalAmount.changePercent).toBe(50);
      expect(comparison.metrics.invoicesCount.difference).toBe(5);
      expect(comparison.metrics.invoicesCount.changePercent).toBe(25);
    });
  });

  describe('calculateProfitAndLoss', () => {
    it('calculates professional P&L metrics from aggregates', async () => {
      const prisma = createPrismaMock();
      const service = new ReportsService(prisma as never, {} as never);

      prisma.salesInvoice.aggregate.mockResolvedValue({ _sum: { totalAmount: 1000 } });
      prisma.salesInvoice.count.mockResolvedValue(8);
      prisma.salesReturnVoucher.aggregate.mockResolvedValue({ _sum: { totalAmount: 100 } });
      prisma.purchaseInvoice.aggregate.mockResolvedValue({ _sum: { totalAmount: 450 } });
      prisma.purchaseInvoice.count.mockResolvedValue(4);
      prisma.expenseVoucher.aggregate.mockResolvedValue({ _sum: { totalAmount: 200 } });
      prisma.vehicleSettlement.aggregate.mockResolvedValue({ _sum: { cashDifferenceAmount: -30 } });

      jest.spyOn(service as any, 'calculateCapitalSnapshot').mockResolvedValue({
        inventoryValue: 500,
        receivablesAmount: 200,
        payablesAmount: 300,
        cashOnHand: 1000,
      });

      const estimateSpy = jest.spyOn(service as any, 'estimateStockCost');
      estimateSpy.mockResolvedValueOnce(400);
      estimateSpy.mockResolvedValueOnce(20);

      const result = await (service as any).calculateProfitAndLoss({
        from: new Date('2026-01-01T00:00:00.000Z'),
        to: new Date('2026-01-31T23:59:59.999Z'),
      });

      expect(result.metrics.netSalesAmount).toBe(900);
      expect(result.metrics.costOfGoodsSoldAmount).toBe(380);
      expect(result.metrics.grossProfitAmount).toBe(520);
      expect(result.metrics.operatingExpensesAmount).toBe(200);
      expect(result.metrics.operatingProfitAmount).toBe(320);
      expect(result.metrics.otherIncomeAmount).toBe(0);
      expect(result.metrics.otherExpensesAmount).toBe(30);
      expect(result.metrics.netProfitAmount).toBe(290);
      expect(result.metrics.openingCapitalAmount).toBe(1400);
      expect(result.metrics.estimatedCapitalAmount).toBe(1690);
      expect(result.metrics.profitMarginPercent).toBeCloseTo(32.22, 2);
      expect(result.metrics.salesInvoicesCount).toBe(8);
      expect(result.metrics.purchaseInvoicesCount).toBe(4);
    });
  });
});
