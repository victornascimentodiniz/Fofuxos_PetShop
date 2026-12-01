import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { StoreSettingsDto } from './store-settings.controller';
@Injectable()
export class StoreSettingsService {
 constructor(private readonly db:PrismaService){}
 get(){return this.db.storeSettings.upsert({where:{id:'main'},create:{id:'main'},update:{}})}
 async update(dto:StoreSettingsDto,userId:string,ipAddress?:string){
   const clean = {storeName:dto.storeName.trim(),...(dto.phone!==undefined?{phone:dto.phone?.trim()||null}:{}),...(dto.whatsapp!==undefined?{whatsapp:dto.whatsapp?.trim()||null}:{}),...(dto.address!==undefined?{address:dto.address?.trim()||null}:{}),...(dto.receiptNote!==undefined?{receiptNote:dto.receiptNote?.trim()||null}:{})};
   return this.db.$transaction(async tx => {
     const settings = await tx.storeSettings.upsert({where:{id:'main'},create:{id:'main',...clean},update:clean});
     await tx.auditLog.create({data:{userId,ipAddress,action:'SETTINGS_UPDATE',entity:'StoreSettings',entityId:'main',description:'Configurações da loja atualizadas.'}});
     return settings;
   });
 }
}
