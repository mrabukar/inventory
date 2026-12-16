import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { UserRole } from "@prisma/client";
import {
  CurrentUser,
  type CurrentUserPayload,
} from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { PageRead } from "../../common/decorators/page-access.decorator";
import {
  CreateInvoiceDiscountDto,
  DiscountReasonDto,
} from "./dto/invoice-discount.dto";
import { InvoiceQueryDto } from "./dto/invoice-query.dto";
import { InvoiceDiscountsService } from "./invoice-discounts.service";
import { InvoicesService } from "./invoices.service";

@Roles(UserRole.admin, UserRole.branch_manager)
@Controller("invoices")
export class InvoicesController {
  constructor(
    private readonly invoicesService: InvoicesService,
    private readonly discounts: InvoiceDiscountsService,
  ) {}

  @Get()
  @PageRead(["invoices", "payments", "customers"], UserRole.branch_manager)
  findAll(
    @Query() query: InvoiceQueryDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.invoicesService.findAll(query, user);
  }

  @Get("discounts/pending")
  @PageRead(["sale-approvals"])
  pendingDiscounts(
    @Query("storeId") storeId: string | undefined,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.discounts.pending(user, storeId);
  }

  @Post(":id/discounts")
  addDiscount(
    @Param("id") id: string,
    @Body() dto: CreateInvoiceDiscountDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.discounts.create(id, dto, user);
  }

  @Patch("discounts/:discountId/approve")
  @Roles(UserRole.admin)
  approveDiscount(
    @Param("discountId") id: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.discounts.approve(id, user);
  }

  @Patch("discounts/:discountId/reject")
  @Roles(UserRole.admin)
  rejectDiscount(
    @Param("discountId") id: string,
    @Body() dto: DiscountReasonDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.discounts.reject(id, dto.reason, user);
  }

  @Patch("discounts/:discountId/remove")
  removeDiscount(
    @Param("discountId") id: string,
    @Body() dto: DiscountReasonDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.discounts.remove(id, dto.reason, user);
  }

  @Get(":id")
  @PageRead(["invoices", "payments", "customers"], UserRole.branch_manager)
  findOne(@Param("id") id: string, @CurrentUser() user: CurrentUserPayload) {
    return this.invoicesService.findOne(id, user);
  }
}
