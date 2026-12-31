import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class IntakeTerminalDto {
  @IsString() @Matches(/^[A-Z0-9][A-Z0-9_-]{1,39}$/) terminalCode!: string;
}

export class IntakeCustomerDto extends IntakeTerminalDto {
  @IsString() @MinLength(2) @MaxLength(150) name!: string;
  @IsOptional() @IsString() @Matches(/^\d{11}$|^\d{14}$/, { message: 'CPF/CNPJ deve conter 11 ou 14 dígitos.' }) document?: string;
  @IsOptional() @IsString() @Matches(/^\d{8,15}$/, { message: 'Informe um telefone válido, somente números.' }) phone?: string;
}

export class IntakePetDto extends IntakeTerminalDto {
  @IsString() @MinLength(1) @MaxLength(100) name!: string;
  @IsIn(['DOG','CAT']) species!: 'DOG' | 'CAT';
  @IsOptional() @IsString() @MaxLength(100) breed?: string;
  @IsOptional() @IsIn(['MALE','FEMALE','UNKNOWN']) sex?: string;
  @IsOptional() @IsString() @Matches(/^\d{1,5}(?:\.\d{1,3})?$/, { message: 'Peso inválido (até 3 casas decimais).' }) weightKg?: string;
  @IsOptional() @IsString() @MaxLength(120) coat?: string;
  @IsOptional() @IsString() @MaxLength(2000) allergies?: string;
  @IsOptional() @IsString() @MaxLength(2000) careNotes?: string;
}
