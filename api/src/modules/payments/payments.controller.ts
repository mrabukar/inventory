import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { CreatePaymentDto } from "./dto/create-payment.dto";
import { PaymentQueryDto } from "./dto/payment-query.dto";
import { ReversePaymentDto } from "./dto/reverse-payment.dto";
import { PaymentsService } from "./payments.service";

@Roles(UserRole.admin, UserRole.branch_manager)
@Controller("payments")
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get()
  @PageRead(["payments", "customers"], UserRole.branch_manager)
  findAll(
    @Query() query: PaymentQueryDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.paymentsService.findAll(query, user);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body() dto: CreatePaymentDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.paymentsService.create(dto, user);
  }

  @Post(":id/reverse")
  @HttpCode(HttpStatus.OK)
  reverse(
    @Param("id") id: string,
    @Body() dto: ReversePaymentDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.paymentsService.reverse(id, dto, user);
  }
}
