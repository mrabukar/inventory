import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Delete,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { memoryStorage } from "multer";
import { UserRole } from "@prisma/client";
import {
  CurrentUser,
  type CurrentUserPayload,
} from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { PageRead } from "../../common/decorators/page-access.decorator";
import { ORGANIZATION_LOGO_MAX_BYTES } from "../../common/storage/organization-logo.constants";
import { BranchLogoService } from "./branch-logo.service";
import { CreditBranchesService } from "./credit-branches.service";
import { BranchStatementQueryDto } from "./dto/branch-statement-query.dto";
import { CreateBranchReturnDto } from "./dto/create-branch-return.dto";
import { CreateCreditBranchDto } from "./dto/create-credit-branch.dto";
import { CreditedStockQueryDto } from "./dto/credited-stock-query.dto";
import { CreditStockDto } from "./dto/credit-stock.dto";
import { SetBranchPriceDto } from "./dto/set-branch-price.dto";
import { UpdateCreditBranchDto } from "./dto/update-credit-branch.dto";

@Controller("credit-branches")
export class CreditBranchesController {
  constructor(
    private readonly creditBranches: CreditBranchesService,
    private readonly branchLogo: BranchLogoService,
  ) {}

  @Get()
  @PageRead([
    "dashboard",
    "branch-dashboard",
    "branch-balances",
    "branch-stock-report",
    "sales",
    "inventory",
    "financial",
    "customers",
    "invoices",
    "payments",
    "receivables",
    "purchases",
    "audit",
    "users",
    "sale-approvals",
    "branch-payments",
    "credit-branches",
  ])
  findAll(@CurrentUser() user: CurrentUserPayload) {
    return this.creditBranches.findAll(user);
  }

  // Declared before ":id" so "stock-credits" is not read as a branch id.
  @Get("stock-credits")
  @PageRead(["purchases"])
  listCreditedStock(
    @Query() query: CreditedStockQueryDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.creditBranches.listCreditedStock(query, user);
  }

  @Get(":id")
  @PageRead(["credit-branches", "dashboard"], UserRole.branch_manager)
  findOne(@Param("id") id: string, @CurrentUser() user: CurrentUserPayload) {
    return this.creditBranches.findOne(id, user);
  }

  @Get(":id/statement")
  @PageRead(["credit-branches"], UserRole.branch_manager)
  getStatement(
    @Param("id") id: string,
    @Query() query: BranchStatementQueryDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.creditBranches.getStatement(id, query, user);
  }

  @Get(":id/credits")
  @PageRead(["credit-branches"])
  listCredits(
    @Param("id") id: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.creditBranches.listCredits(id, user);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.admin)
  createBranch(
    @Body() dto: CreateCreditBranchDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.creditBranches.createBranch(dto, user);
  }

  @Patch(":id")
  @Roles(UserRole.admin, UserRole.branch_manager)
  updateBranch(
    @Param("id") id: string,
    @Body() dto: UpdateCreditBranchDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.creditBranches.updateBranch(id, dto, user);
  }

  @Post(":id/logo")
  @Roles(UserRole.admin, UserRole.branch_manager)
  @UseInterceptors(
    FileInterceptor("logo", {
      storage: memoryStorage(),
      limits: { fileSize: ORGANIZATION_LOGO_MAX_BYTES },
    }),
  )
  uploadLogo(
    @Param("id") id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.branchLogo.upload(id, user, file);
  }

  @Delete(":id/logo")
  @Roles(UserRole.admin, UserRole.branch_manager)
  deleteLogo(@Param("id") id: string, @CurrentUser() user: CurrentUserPayload) {
    return this.branchLogo.remove(id, user);
  }

  @Get(":id/logo")
  @PageRead(
    ["credit-branches", "invoices", "payments", "customers"],
    UserRole.branch_manager,
  )
  async getLogo(
    @Param("id") id: string,
    @CurrentUser() user: CurrentUserPayload,
    @Res() res: Response,
  ) {
    const object = await this.branchLogo.getObject(id, user);
    res.setHeader("Content-Type", object.contentType);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.send(object.body);
  }

  @Post(":id/credits")
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.admin)
  creditStock(
    @Param("id") id: string,
    @Body() dto: CreditStockDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.creditBranches.creditStock(id, dto, user);
  }

  @Patch(":id/prices/:productId")
  @Roles(UserRole.admin)
  setBranchPrice(
    @Param("id") id: string,
    @Param("productId") productId: string,
    @Body() dto: SetBranchPriceDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.creditBranches.setBranchSellingPrice(
      id,
      productId,
      dto.sellingPrice,
      user,
    );
  }

  @Post(":id/returns")
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.admin)
  createReturn(
    @Param("id") id: string,
    @Body() dto: CreateBranchReturnDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.creditBranches.createReturn(id, dto, user);
  }
}
