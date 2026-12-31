import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BathController } from './bath.controller';
import { SuppliesModule } from '../supplies/supplies.module';
import { BathService } from './bath.service';
import { BathDeliveryService } from './bath-delivery.service';
import { BathIntakeController } from './bath-intake.controller';
import { BathIntakeService } from './bath-intake.service';
@Module({ imports: [AuthModule, SuppliesModule], controllers: [BathController, BathIntakeController], providers: [BathService, BathDeliveryService, BathIntakeService] })
export class BathModule {}
