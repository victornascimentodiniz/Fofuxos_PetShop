import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BathController } from './bath.controller';
import { SuppliesModule } from '../supplies/supplies.module';
import { BathService } from './bath.service';
import { BathDeliveryService } from './bath-delivery.service';
@Module({ imports: [AuthModule, SuppliesModule], controllers: [BathController], providers: [BathService, BathDeliveryService] })
export class BathModule {}
