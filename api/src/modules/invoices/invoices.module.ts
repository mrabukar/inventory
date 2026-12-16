import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { InvoiceDiscountsService } from "./invoice-discounts.service";
import { InvoicesController } from "./invoices.controller";
import { InvoicesService } from "./invoices.service";

@Module({
  imports: [PrismaModule],
  controllers: [InvoicesController],
  providers: [InvoicesService, InvoiceDiscountsService],
  exports: [InvoicesService],
})
export class InvoicesModule {}
