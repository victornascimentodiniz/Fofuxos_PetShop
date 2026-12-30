import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { CreateSaleDto } from './dto/sale.dto';
import { CancelSaleDto } from './dto/cancel-sale.dto';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { SalesService } from './sales.service';

@Controller('pos/sales')
@UseGuards(AuthGuard, PermissionsGuard)
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Get('products')
  @RequirePermissions('pos.access', 'pos.sell')
  products(@Query('search') search?: string) {
    return this.sales.products(search);
  }

  @Get()
  @RequirePermissions('pos.access', 'pos.sell')
  list(@Query('terminalCode') terminalCode?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.sales.list(terminalCode, page, limit);
  }

  @Get(':id')
  @RequirePermissions('pos.access', 'pos.sell')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.sales.get(id);
  }

  // O caixa pode solicitar; a senha de gerente ou administrador é obrigatória e validada no servidor.
  @Post(':id/cancel')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @RequirePermissions('pos.access', 'pos.sell')
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelSaleDto, @Req() request: AuthenticatedRequest) {
    return this.sales.cancel(id, dto, request.user.id, request.ip);
  }

  @Post()
  @RequirePermissions('pos.access', 'pos.sell')
  create(@Body() dto: CreateSaleDto, @Req() request: AuthenticatedRequest) {
    return this.sales.create(dto, request.user.id, request.user.permissions ?? [], request.ip);
  }
}
