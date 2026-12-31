import { BadRequestException } from '@nestjs/common';
import { CashShift } from '../generated/prisma/enums';

export function cashShiftLabel(shift: CashShift | null | undefined): string {
  return shift === CashShift.MORNING ? 'Manhã' : shift === CashShift.AFTERNOON ? 'Tarde' : 'Não informado';
}

/** undefined: todos; null: caixas legados sem classificação; enum: turno escolhido. */
export function cashShiftFilter(raw?: string): CashShift | null | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (raw === 'UNSPECIFIED') return null;
  if (raw === CashShift.MORNING || raw === CashShift.AFTERNOON) return raw;
  throw new BadRequestException('Turno inválido. Selecione manhã, tarde ou não informado.');
}
