import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

export class ItemDiscountDto {
  @IsIn(["amount", "each", "percent"])
  type!: "amount" | "each" | "percent";

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  value!: number;
}

export class SaleDiscountDto {
  @IsIn(["amount", "percent"])
  type!: "amount" | "percent";

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  value!: number;
}

export class SaleItemInputDto {
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  quantitySold!: number;

  /** Direct sales and credit branches only. */
  @IsOptional()
  @ValidateNested()
  @Type(() => ItemDiscountDto)
  discount?: ItemDiscountDto;
}

export class CreateSaleDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SaleItemInputDto)
  items!: SaleItemInputDto[];

  /** A discount on the whole sale, after any on its items. */
  @IsOptional()
  @ValidateNested()
  @Type(() => SaleDiscountDto)
  saleDiscount?: SaleDiscountDto;

  @IsString()
  @IsNotEmpty()
  saleDate!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  customerId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  locationId?: string;

  /** Billing orgs only. Portion of the sale paid at recording time (0 = credit). */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  paidAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
