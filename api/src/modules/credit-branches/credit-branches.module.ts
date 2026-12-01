import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { ProductsModule } from "../products/products.module";
import { StoresModule } from "../stores/stores.module";
import { BranchLogoService } from "./branch-logo.service";
import { CreditBranchesController } from "./credit-branches.controller";
import { CreditBranchesService } from "./credit-branches.service";

@Module({
  imports: [PrismaModule, ProductsModule, StoresModule],
  controllers: [CreditBranchesController],
  providers: [CreditBranchesService, BranchLogoService],
  exports: [CreditBranchesService],
})
export class CreditBranchesModule {}
