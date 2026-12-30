import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { PermissionsModule } from './permissions/permissions.module';
import { ProductsModule } from './products/products.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { CustomersModule } from './customers/customers.module';
import { OperatorsModule } from './operators/operators.module';
import { StorageLocationsModule } from './storage-locations/storage-locations.module';
import { CashHoldersModule } from './cash-holders/cash-holders.module';
import { PaymentMethodsModule } from './payment-methods/payment-methods.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { PostingModule } from './posting/posting.module';
import { DistributionTripsModule } from './distribution-trips/distribution-trips.module';
import { VehicleSettlementsModule } from './vehicle-settlements/vehicle-settlements.module';
import { PurchaseInvoicesModule } from './purchase-invoices/purchase-invoices.module';
import { SupplierPaymentVouchersModule } from './supplier-payment-vouchers/supplier-payment-vouchers.module';
import { StockTransferVouchersModule } from './stock-transfer-vouchers/stock-transfer-vouchers.module';
import { SalesInvoicesModule } from './sales-invoices/sales-invoices.module';
import { ReceiptVouchersModule } from './receipt-vouchers/receipt-vouchers.module';
import { ExpenseVouchersModule } from './expense-vouchers/expense-vouchers.module';
import { SalesReturnVouchersModule } from './sales-return-vouchers/sales-return-vouchers.module';
import { StockAdjustmentVouchersModule } from './stock-adjustment-vouchers/stock-adjustment-vouchers.module';
import { InventoryCountDocumentsModule } from './inventory-count-documents/inventory-count-documents.module';
import { OpeningBalanceDocumentsModule } from './opening-balance-documents/opening-balance-documents.module';
import { ApprovalActionsModule } from './approval-actions/approval-actions.module';
import { DocumentAttachmentsModule } from './document-attachments/document-attachments.module';
import { ReportsModule } from './reports/reports.module';
import { SequencesModule } from './sequences/sequences.module';
import { SystemResetModule } from './system-reset/system-reset.module';
import { AppSettingsModule } from './app-settings/app-settings.module';
import { BackupsModule } from './backups/backups.module';
import { AppController } from './app.controller';

@Module({
  controllers: [AppController],
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
    ProductsModule,
    SuppliersModule,
    CustomersModule,
    OperatorsModule,
    StorageLocationsModule,
    CashHoldersModule,
    PaymentMethodsModule,
    VehiclesModule,
    PostingModule,
    DistributionTripsModule,
    VehicleSettlementsModule,
    PurchaseInvoicesModule,
    SupplierPaymentVouchersModule,
    StockTransferVouchersModule,
    SalesInvoicesModule,
    ReceiptVouchersModule,
    ExpenseVouchersModule,
    SalesReturnVouchersModule,
    StockAdjustmentVouchersModule,
    InventoryCountDocumentsModule,
    OpeningBalanceDocumentsModule,
    ApprovalActionsModule,
    DocumentAttachmentsModule,
    ReportsModule,
    SequencesModule,
    SystemResetModule,
    AppSettingsModule,
    BackupsModule,
  ],
})
export class AppModule {}
