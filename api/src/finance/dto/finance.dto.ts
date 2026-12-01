import { IsEnum, IsOptional, IsString, MaxLength, Matches } from 'class-validator';

export enum FinanceEntryTypeDto { PAYABLE = 'PAYABLE', RECEIVABLE = 'RECEIVABLE' }
export class CreateFinancialEntryDto {
  @IsEnum(FinanceEntryTypeDto) type!: FinanceEntryTypeDto;
  @IsString() @MaxLength(200) description!: string;
  @IsString() @Matches(/^\d{1,13}(\.\d{1,2})?$/) amount!: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) dueDate!: string;
  @IsOptional() @IsString() @MaxLength(100) category?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}
export class SettleFinancialEntryDto {
  @IsOptional() @IsString() @MaxLength(50) paymentMethod?: string;
}
export class LinkPurchaseDto {
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) dueDate!: string;
}
