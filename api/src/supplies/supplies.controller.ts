import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { SuppliesService } from './supplies.service';

@Controller('supplies')
@UseGuards(AuthGuard, PermissionsGuard)
export class SuppliesController {
  constructor(private readonly supplies: SuppliesService) {}

  @Get()
  @RequirePermissions('stock.view', 'products.cost')
  list() { return this.supplies.list(); }

  @Get('report')
  @RequirePermissions('stock.view', 'products.cost')
  report(@Query('start') start?: string, @Query('end') end?: string) {
    return this.supplies.report(start, end);
  }

  @Post('rules')
  @RequirePermissions('products.update', 'stock.view')
  rule(@Body() data: { productId: string; species: string; size: string; quantityMl: string; active?: boolean }, @Req() req: AuthenticatedRequest) {
    return this.supplies.rule(data, req.user.id, req.ip);
  }

  @Post('count')
  @RequirePermissions('stock.adjust')
  count(@Body() data: { productId: string; countedMl: string; reason: string }, @Req() req: AuthenticatedRequest) {
    return this.supplies.count(data, req.user.id, req.ip);
  }
}
