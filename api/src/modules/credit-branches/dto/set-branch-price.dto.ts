import { Type } from "class-transformer";
import { IsNumber, IsPositive } from "class-validator";

export class SetBranchPriceDto {
  /** What the branch sells each unit of this product at. */
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  sellingPrice!: number;
}
