import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsPositive,
  IsString,
  MaxLength,
} from "class-validator";

export class CreateInvoiceDiscountDto {
  /** A percentage is of the balance still due. */
  @IsIn(["amount", "percent"])
  type!: "amount" | "percent";

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  value!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class DiscountReasonDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}
