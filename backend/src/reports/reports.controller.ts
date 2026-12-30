import { Body, Controller, Get, Headers, Patch, Query } from '@nestjs/common';
import { ReportQueryDto, UpdateQuantityAlertThresholdDto } from './reports.dto';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get('inventory-balances')
  inventoryBalances(@Query() query: ReportQueryDto) {
    return this.service.inventoryBalances(query);
  }

  @Get('stock-ledger')
  stockLedger(@Query() query: ReportQueryDto) {
    return this.service.stockLedger(query);
  }

  @Get('quantity-alerts')
  quantityAlerts(@Query() query: ReportQueryDto) {
    return this.service.quantityAlerts(query);
  }

  @Get('material-filters')
  materialFilters() {
    return this.service.materialFilters();
  }

  @Patch('quantity-alerts/thresholds')
  updateQuantityAlertThreshold(@Body() dto: UpdateQuantityAlertThresholdDto) {
    return this.service.updateQuantityAlertThreshold(dto);
  }

  @Get('customer-balances')
  customerBalances(@Query() query: ReportQueryDto) {
    return this.service.customerBalances(query);
  }

  @Get('supplier-balances')
  supplierBalances(@Query() query: ReportQueryDto) {
    return this.service.supplierBalances(query);
  }

  @Get('cash-balances')
  cashBalances() {
    return this.service.cashBalances();
  }

  @Get('vehicle-custody-balances')
  vehicleCustodyBalances(@Query() query: ReportQueryDto) {
    return this.service.vehicleCustodyBalances(query);
  }

  @Get('trip-summary')
  tripSummary(@Query() query: ReportQueryDto) {
    return this.service.tripSummary(query);
  }

  @Get('sales-summary')
  salesSummary(@Query() query: ReportQueryDto) {
    return this.service.salesSummary(query);
  }

  @Get('receipts-summary')
  receiptsSummary(@Query() query: ReportQueryDto) {
    return this.service.receiptsSummary(query);
  }

  @Get('vehicle-settlements-summary')
  vehicleSettlementsSummary(@Query() query: ReportQueryDto) {
    return this.service.vehicleSettlementsSummary(query);
  }

  @Get('profit-summary')
  profitSummary(
    @Headers('x-profit-password') profitPassword: string | undefined,
    @Query() query: ReportQueryDto,
  ) {
    return this.service.profitSummary(profitPassword, query);
  }

  @Get('financial-overview')
  financialOverview(@Query() query: ReportQueryDto) {
    return this.service.financialOverview(query);
  }

  @Get('dashboard-summary')
  dashboardSummary(@Query() query: ReportQueryDto) {
    return this.service.dashboardSummary(query);
  }
}
