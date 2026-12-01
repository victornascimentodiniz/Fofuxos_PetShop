import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { AuditService, type AuditFilters } from './audit.service';

@Controller('audit')
@UseGuards(AuthGuard, PermissionsGuard)
export class AuditController {
  constructor(private readonly service: AuditService) {}

  @Get('options')
  @RequirePermissions('audit.view')
  options() { return this.service.options(); }

  @Get('summary')
  @RequirePermissions('audit.view')
  summary(@Query() filters: AuditFilters) { return this.service.summary(filters); }

  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="fofuxos-auditoria.csv"')
  @RequirePermissions('audit.export')
  export(@Query() filters: AuditFilters) { return this.service.csv(filters); }

  @Get()
  @RequirePermissions('audit.view')
  list(@Query() filters: AuditFilters) { return this.service.list(filters); }
}
