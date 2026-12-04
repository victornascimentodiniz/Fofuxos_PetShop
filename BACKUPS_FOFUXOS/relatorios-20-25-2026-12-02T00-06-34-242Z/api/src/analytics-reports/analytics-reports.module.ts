import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AnalyticsReportsController } from './analytics-reports.controller';
import { AnalyticsReportsService } from './analytics-reports.service';

@Module({
  imports: [AuthModule],
  controllers: [AnalyticsReportsController],
  providers: [AnalyticsReportsService],
})
export class AnalyticsReportsModule {}
