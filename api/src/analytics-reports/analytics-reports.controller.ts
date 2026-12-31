import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { AnalyticsReportsService } from './analytics-reports.service';

@Controller('analytics-reports')
@UseGuards(AuthGuard, PermissionsGuard)
@RequirePermissions('reports.view')
export class AnalyticsReportsController {
  constructor(private readonly reports: AnalyticsReportsService) {}

  @Get('operators/list')
  operators() {
    return this.reports.operatorOptions();
  }

  @Get(':kind')
  getReport(
    @Param('kind') kind: string,
    @Query('start') start?: string,
    @Query('end') end?: string,
    @Query('terminal') terminal?: string,
    @Query('operatorId') operatorId?: string,
    @Query('shift') shift?: string,
  ) {
    return this.reports.generate(kind, { start, end, terminal, operatorId, shift });
  }
}
