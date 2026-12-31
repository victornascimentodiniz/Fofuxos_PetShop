import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { BathService, type ConsumptionDto, type VisitDto, type VisitStatusDto, type TransferBayDto } from './bath.service';
import { BathDeliveryService } from './bath-delivery.service';

@Controller('bath')
@UseGuards(AuthGuard, PermissionsGuard)
export class BathController {
  constructor(private readonly bathService: BathService, private readonly delivery: BathDeliveryService) {}

  @Get('board') @RequirePermissions('pos.access')
  board(@Query('terminalCode') terminalCode?: string) { return this.bathService.board(terminalCode); }

  @Get('rates') @RequirePermissions('services.view')
  rates() { return this.bathService.rates(); }

  @Get('service-options') @RequirePermissions('pos.access')
  serviceOptions() { return this.bathService.serviceOptions(); }

  @Post('rates') @RequirePermissions('products.update', 'products.price')
  setRate(@Body() data: { serviceKey: string; size: string; productId: string }, @Req() req: AuthenticatedRequest) {
    return this.bathService.setRate(data, req.user.id, req.ip);
  }

  @Post('rates/table') @RequirePermissions('products.update', 'products.price')
  saveTable(@Body() data: { serviceKey: string; species: string; productId: string; prices: Record<string, string | number> }, @Req() req: AuthenticatedRequest) {
    return this.bathService.saveRateTable(data, req.user.id, req.ip);
  }

  @Get('ready') @RequirePermissions('pos.access', 'pos.sell')
  ready(@Query('terminalCode') terminalCode?: string, @Query('fulfillmentMode') fulfillmentMode?: string) { return this.bathService.readyForCheckout(terminalCode, fulfillmentMode); }

  @Post('bays/configure') @RequirePermissions('pos.access')
  configureBays(@Body() data: { count: number }, @Req() req: AuthenticatedRequest) {
    return this.bathService.configureBays(data, req.user.id, req.ip);
  }

  @Get('pets') @RequirePermissions('pos.access')
  pets(@Query('search') search?: string) { return this.bathService.findPets(search); }

  @Get('products') @RequirePermissions('pos.access')
  products(@Query('search') search?: string) { return this.bathService.findProducts(search); }

  @Post('visits') @RequirePermissions('pos.access')
  create(@Body() data: VisitDto, @Req() req: AuthenticatedRequest) {
    return this.bathService.create(data, req.user.id, req.ip);
  }

  @Post('visits/:id/fulfillment') @RequirePermissions('pos.access')
  fulfillment(@Param('id', ParseUUIDPipe) id: string, @Body() data: { terminalCode: string; fulfillmentMode: 'PICKUP' | 'DELIVERY' }, @Req() req: AuthenticatedRequest) {
    return this.bathService.setFulfillment(id, data, req.user.id, req.ip);
  }

  @Post('visits/:id/price') @RequirePermissions('pos.access')
  price(@Param('id', ParseUUIDPipe) id: string, @Body() data: { size?: string }, @Req() req: AuthenticatedRequest) {
    return this.bathService.priceExistingVisit(id, data?.size, req.user.id, req.ip);
  }

  @Post('visits/:id/transfer-bay') @RequirePermissions('pos.access')
  transferBay(@Param('id', ParseUUIDPipe) id: string, @Body() data: TransferBayDto, @Req() req: AuthenticatedRequest) {
    return this.bathService.transferBay(id, data, req.user.id, req.ip);
  }

  @Post('visits/:id/status') @RequirePermissions('pos.access')
  status(@Param('id', ParseUUIDPipe) id: string, @Body() data: VisitStatusDto, @Req() req: AuthenticatedRequest) {
    return this.bathService.status(id, data, req.user.id, req.ip);
  }

  @Post('visits/:id/consumption') @RequirePermissions('pos.access')
  consume(@Param('id', ParseUUIDPipe) id: string, @Body() data: ConsumptionDto, @Req() req: AuthenticatedRequest) {
    return this.bathService.consume(id, data, req.user.id, req.ip);
  }

  @Get('deliveries') @RequirePermissions('pos.access')
  deliveries(@Query('terminalCode') terminalCode: string) { return this.delivery.list(terminalCode); }

  @Post('deliveries') @RequirePermissions('pos.access', 'pos.sell')
  prepareDelivery(@Body() data: {visitId:string;terminalCode:string;driverName:string;address:string;notes?:string;items:{productId:string;quantity:string}[]}, @Req() req: AuthenticatedRequest) {
    return this.delivery.prepare(data,req.user.id,req.ip);
  }

  @Post('deliveries/:id/update') @RequirePermissions('pos.access', 'pos.sell')
  updateDelivery(@Param('id',ParseUUIDPipe) id:string,@Body() data:{terminalCode:string;driverName:string;address:string;items:{productId:string;quantity:string}[]},@Req() req:AuthenticatedRequest) {
    return this.delivery.updatePreparing(id,data,req.user.id,req.ip);
  }

  @Post('deliveries/:id/dispatch') @RequirePermissions('pos.access', 'pos.sell')
  dispatchDelivery(@Param('id',ParseUUIDPipe) id:string,@Body() data:{terminalCode:string},@Req() req:AuthenticatedRequest) {
    return this.delivery.dispatch(id,data?.terminalCode,req.user.id,req.ip);
  }

  @Post('deliveries/:id/confirm') @RequirePermissions('pos.access')
  confirmDelivery(@Param('id',ParseUUIDPipe) id:string,@Body() data:{terminalCode:string;recipient?:string;notes?:string},@Req() req:AuthenticatedRequest) {
    return this.delivery.confirm(id,data,req.user.id,req.ip);
  }

  @Get('report') @RequirePermissions('pos.access')
  report(@Query('from') from?: string, @Query('to') to?: string) {
    return this.bathService.report(from, to);
  }
}
