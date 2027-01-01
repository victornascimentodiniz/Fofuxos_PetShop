import { ArgumentsHost, Catch, ExceptionFilter, HttpException, LoggerService } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import type { Request, Response, NextFunction } from 'express';

const dir = process.env.FOFUXOS_LOG_DIR || join(process.cwd(), 'logs');
const limit = 2 * 1024 * 1024;
const file = join(dir,'api.jsonl');
const version = /^\d+\.\d+\.\d+(?:[-.\w]*)?$/.test(process.env.FOFUXOS_VERSION||'') ? process.env.FOFUXOS_VERSION : 'local';
const token = (v: unknown) => typeof v==='string' && /^[A-Za-z0-9_:. -]{1,90}$/.test(v) ? v : undefined;
export function safeError(error: unknown) {
  const e=error as {name?:unknown;code?:unknown;stack?:unknown} | undefined;
  const frames=typeof e?.stack==='string' ? e.stack.split('\n').slice(1).map(line=>{
    // Retain only code locations, not messages, parameter values, or OS user paths.
    const m=line.replace(/\\/g,'/').match(/\/(dist|src|node_modules)\/([a-zA-Z0-9_@./-]+\.(?:[cm]?js|tsx?)):(\d+):(\d+)/);
    return m ? m[1]+'/'+m[2]+':'+m[3]+':'+m[4] : undefined;
  }).filter(Boolean).slice(0,12) : [];
  return {errorType:token(e?.name)||'Error',code:token(e?.code),frames};
}
export function apiLog(event:string,fields:Record<string,unknown>={}) {
  try {
    mkdirSync(dir,{recursive:true});
    if(existsSync(file)&&statSync(file).size>=limit){
      const oldest=file+'.4'; if(existsSync(oldest))unlinkSync(oldest);
      for(let n=3;n>=1;n--)if(existsSync(file+'.'+n))renameSync(file+'.'+n,file+'.'+(n+1));
      renameSync(file,file+'.1');
    }
    appendFileSync(file,JSON.stringify({time:new Date().toISOString(),app:'api',version,event,...fields})+'\n',{encoding:'utf8',mode:0o600});
  } catch { console.error('[Fofuxos] Falha ao gravar log da API.'); }
}
type DiagnosticRequest=Request & {fofuxosReference?:string};
function knownRoute(req:DiagnosticRequest) {
  const value=req.route?.path;
  return typeof value==='string' && /^\/[a-zA-Z0-9_/:.-]{0,160}$/.test(value) ? value : 'unmatched';
}
export function requestDiagnostics(req:DiagnosticRequest,res:Response,next:NextFunction){
  const id=randomUUID();req.fofuxosReference=id;res.setHeader('X-Fofuxos-Request-ID',id);
  const start=Date.now();
  res.once('finish',()=>{
    if(res.statusCode>=400 || Date.now()-start>=3000)apiLog('http_result',{ref:id,method:req.method,route:knownRoute(req),status:res.statusCode,durationMs:Date.now()-start});
  });
  next();
}
@Catch()
export class DiagnosticFilter implements ExceptionFilter {
  catch(error:unknown,host:ArgumentsHost){
    const http=host.switchToHttp();
    const req=http.getRequest<DiagnosticRequest>(); const res=http.getResponse<Response>();
    const status=error instanceof HttpException?error.getStatus():500;
    const ref=req.fofuxosReference||randomUUID();
    if(status>=500)apiLog('request_exception',{ref,route:knownRoute(req),method:req.method,status,...safeError(error)});
    if(res.headersSent){if(!res.writableEnded)res.end();return;}
    if(status>=500){
      res.status(status).json({statusCode:status,message:'Erro interno. Referência: '+ref,reference:ref});
      return;
    }
    const result=(error as HttpException).getResponse();
    res.status(status).json(typeof result==='string'?{statusCode:status,message:result}:result);
  }
}
// Nest lifecycle, including initialization failures: do not persist arbitrary messages
// from the framework (which may include DSNs, credentials or customer values).
export class SafeNestLogger implements LoggerService {
  log(_message:unknown,context?:string){if(context==='NestApplication')apiLog('nest_ready');}
  error(message:unknown,...args:unknown[]){apiLog('nest_error',{...safeError(message instanceof Error?message:{stack:typeof args[0]==='string'?args[0]:'',name:'NestError'}),context:token(args.at(-1))});}
  warn(_message:unknown,...args:unknown[]){apiLog('nest_warning',{context:token(args.at(-1))});}
  debug(){/* no debug data in production logs */}
  verbose(){/* no verbose data in production logs */}
  fatal(message:unknown,...args:unknown[]){this.error(message,...args);}
}
