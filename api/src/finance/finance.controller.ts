import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { CreateFinancialEntryDto, LinkPurchaseDto, SettleFinancialEntryDto } from './dto/finance.dto';
import { FinanceService } from './finance.service';

@Controller('finance')
@UseGuards(AuthGuard, PermissionsGuard)
export class FinanceController {
  constructor(private readonly service: FinanceService) {}
  // FOFUXOS-20.33: exige permissões de relatórios E de financeiro.
  @Get('general-report')
  @RequirePermissions('reports.view', 'finance.view')
  generalReport(@Query('start') start?: string, @Query('end') end?: string) {
    return this.service.generalReport(start, end);
  }

  @Get('summary') @RequirePermissions('finance.view') summary() { return this.service.summary(); }
  @Get('purchases/eligible') @RequirePermissions('finance.view') eligiblePurchases() { return this.service.eligiblePurchases(); }
  @Get() @RequirePermissions('finance.view') list(@Query('type') type?: string, @Query('status') status?: string, @Query('page') page?: string) { return this.service.list(type, status, page); }
  @Post() @RequirePermissions('finance.view') create(@Body() dto: CreateFinancialEntryDto, @Req() req: AuthenticatedRequest) {
    const required = dto.type === 'PAYABLE' ? 'finance.expense' : 'finance.income';
    if (!req.user.permissions.includes(required)) return this.service.forbidden();
    return this.service.create(dto, req.user.id, req.ip);
  }
  @Post('purchases/:id/payable') @RequirePermissions('finance.expense') fromPurchase(@Param('id', ParseUUIDPipe) id: string, @Body() dto: LinkPurchaseDto, @Req() req: AuthenticatedRequest) {
    return this.service.fromPurchase(id, dto, req.user.id, req.ip);
  }
  @Post(':id/settle') @RequirePermissions('finance.settlement') settle(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SettleFinancialEntryDto, @Req() req: AuthenticatedRequest) {
    return this.service.settle(id, dto, req.user.id, req.ip);
  }
  @Post(':id/cancel') @RequirePermissions('finance.reverse') cancel(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.service.cancel(id, req.user.id, req.ip);
  }
}
