import { IsBoolean, IsOptional, IsString, Length, MaxLength, MinLength } from 'class-validator';

export class CancelSaleDto {
  @IsString()
  @Length(2, 50)
  authorizerUsername!: string;

  @IsString()
  @MinLength(1)
  authorizerPassword!: string;

  @IsString()
  @Length(5, 500)
  reason!: string;

  @IsOptional()
  @IsBoolean()
  externalRefundConfirmed?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  refundReference?: string;
}
