
import { NestFactory } from '@nestjs/core';
import {
  ValidationPipe,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import helmet from 'helmet';
import cookieParser from 'cookie-parser';

import { AppModule } from './app.module';
import { DiagnosticFilter, SafeNestLogger, apiLog, requestDiagnostics, safeError } from './diagnostics/diagnostics';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { ...(process.env.NODE_ENV==='production'?{logger:new SafeNestLogger()}:{}), abortOnError: false });

  const configService = app.get(ConfigService);

  app.use(requestDiagnostics);
  app.useGlobalFilters(new DiagnosticFilter());

  // Cabeçalhos de segurança HTTP
  app.use(helmet());

  // Leitura de cookies de autenticação
  app.use(cookieParser());

  // Configuração de acesso do front-end
  app.enableCors({
    origin: configService.getOrThrow<string>(
      'FRONTEND_URL',
    ),
    credentials: true,
    exposedHeaders: ['X-Fofuxos-Request-ID'],
  });

  // Prefixo das rotas
  app.setGlobalPrefix('api');

  // Validação das requisições
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Encerramento seguro da aplicação
  app.enableShutdownHooks();

  const port = Number(
    configService.get<string>('PORT') ?? 3001,
  );

  await app.listen(port, '127.0.0.1');

  apiLog('api_ready',{port});
  console.log('Fofuxos API online na porta '+port);
}

process.on('uncaughtExceptionMonitor',error=>apiLog('fatal_exception',safeError(error)));
void bootstrap().catch(error=>{apiLog('startup_failed',safeError(error));process.exitCode=1;process.exit(1);});
