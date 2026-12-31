import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { IntakeCustomerDto, IntakePetDto } from './bath-intake.dto';
import { BathIntakeService } from './bath-intake.service';

@Controller('bath/intake')
@UseGuards(AuthGuard,PermissionsGuard)
export class BathIntakeController {
  constructor(private readonly service: BathIntakeService) {}

  @Get('customers') @RequirePermissions('pos.access')
  search(@Query('terminalCode') terminalCode:string,@Query('search') search:string|undefined,@Query('page') page:string|undefined,@Req() req:AuthenticatedRequest) {
    return this.service.search(terminalCode,search ?? '',req.user.id,page ?? '1');
  }

  @Post('customers') @RequirePermissions('pos.access','customers.create')
  createCustomer(@Body() body:IntakeCustomerDto,@Req() req:AuthenticatedRequest) {
    return this.service.createCustomer(body,req.user.id,req.ip);
  }

  @Post('customers/:id/pets') @RequirePermissions('pos.access','pets.create')
  createPet(@Param('id',ParseUUIDPipe) id:string,@Body() body:IntakePetDto,@Req() req:AuthenticatedRequest) {
    return this.service.createPet(id,body,req.user.id,req.ip);
  }
}
