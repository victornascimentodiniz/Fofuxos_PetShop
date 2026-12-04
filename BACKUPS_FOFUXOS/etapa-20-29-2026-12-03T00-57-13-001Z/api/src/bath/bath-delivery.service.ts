import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const include = {
  visit: { include: { pet: { include: { customer: { select: { name: true, phone: true, address: true, number: true, neighborhood: true, city: true, state: true, zipCode: true } } } }, lines: true, sale: {select:{id:true,number:true}} } },
  items: { orderBy: { name: 'asc' as const } }, sale: {select:{id:true,number:true,totalAmount:true}},
} as const;
type ItemInput = {productId: string; quantity: string};

@Injectable()
export class BathDeliveryService {
  constructor(private readonly db: PrismaService) {}

  private async cashSession(tx: Prisma.TransactionClient, terminalCode: string, userId?: string) {
    if (typeof terminalCode !== 'string' || !/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(terminalCode)) throw new BadRequestException('Terminal inválido.');
    const session = await tx.cashSession.findFirst({ where: { terminalCode, status: 'OPEN' } });
    if (!session) throw new ConflictException('Abra o caixa para gerenciar entregas.');
    if (userId && session.openedById !== userId) throw new ConflictException('O caixa pertence a outro operador.');
    return session;
  }

  private belongsToSession(visit: { cashSessionId: string | null; createdAt: Date; createdById: string }, session: { id: string; openedAt: Date; openedById: string }) {
    return visit.cashSessionId === session.id || (visit.cashSessionId === null && visit.createdAt >= session.openedAt && visit.createdById === session.openedById);
  }

  async list(terminalCode: string) {
    if (!terminalCode) throw new BadRequestException('Informe o terminal.');
    const session = await this.db.cashSession.findFirst({ where: { terminalCode, status: 'OPEN' } });
    if (!session) return [];
    return this.db.bathDeliveryOrder.findMany({
      where: { visit: { is: { OR: [ { cashSessionId: session.id }, { cashSessionId: null, createdAt: { gte: session.openedAt }, createdById: session.openedById } ] } } },
      include, orderBy: { createdAt: 'desc' }, take: 200,
    });
  }

  async prepare(data: {visitId: string;terminalCode:string;driverName:string;address:string;notes?:string;items:ItemInput[]}, userId:string, ipAddress?:string) {
    if (!data || !uuid.test(data.visitId || '')) throw new BadRequestException('Atendimento inválido.');
    const driver = data.driverName?.trim(); const address = data.address?.trim();
    if (!driver || driver.length > 120 || !address || address.length > 300 || (data.notes?.length || 0)>2000)
      throw new BadRequestException('Informe entregador e endereço válidos.');
    if (!Array.isArray(data.items) || data.items.length>30) throw new BadRequestException('Lista de produtos inválida.');
    if (new Set(data.items.map(i=>i.productId)).size!==data.items.length || data.items.some(i=>!uuid.test(i.productId || '')))
      throw new BadRequestException('Produtos inválidos ou repetidos.');
    return this.db.$transaction(async tx => {
      const session = await this.cashSession(tx, data.terminalCode, userId);
      const visit = await tx.bathVisit.findUnique({where:{id:data.visitId},include:{lines:true,deliveryOrder:true}});
      if (!visit || visit.status!=='READY' || visit.saleId || visit.deliveryOrder) throw new ConflictException('Atendimento não está pronto ou já possui uma entrega/cobrança.');
      if (!this.belongsToSession(visit,session)) throw new ConflictException('Atendimento pertence a outro caixa.');
      if (visit.fulfillmentMode !== 'DELIVERY') throw new BadRequestException('Marque Entrega externa no atendimento antes de preparar o pedido.');
      if (!visit.lines.length) throw new BadRequestException('Precifique o atendimento antes da entrega.');
      const products = await tx.product.findMany({where:{id:{in:data.items.map(i=>i.productId)}},select:{id:true,name:true,active:true,isService:true,controlStock:true,salePrice:true,unit:true,saleType:true}});
      const byId = new Map(products.map(product=>[product.id,product]));
      const lines = data.items.map(i=>{
        const product=byId.get(i.productId);
        if(!product||!product.active||!product.controlStock||product.isService) throw new BadRequestException('Selecione somente mercadorias físicas ativas.');
        if(visit.lines.some(l=>l.productId===i.productId)) throw new BadRequestException('Serviço do banho não pode ser vendido como produto extra.');
        if(!/^\d{1,8}(\.\d{1,3})?$/.test(i.quantity)) throw new BadRequestException('Quantidade inválida.');
        const quantity=new Prisma.Decimal(i.quantity);
        if(quantity.lte(0)||(product.saleType==='UNIT'&&!quantity.isInteger())) throw new BadRequestException('Quantidade inválida para a unidade do produto.');
        if(product.salePrice.lte(0)) throw new BadRequestException('Produto sem preço.');
        return {productId:product.id,name:product.name,quantity,unitPrice:product.salePrice};
      });
      const order=await tx.bathDeliveryOrder.create({data:{visitId:data.visitId,driverName:driver,address,notes:data.notes?.trim()||null,createdById:userId,items:{create:lines}},include});
      await tx.auditLog.create({data:{userId,ipAddress,action:'BATH_DELIVERY_PREPARED',entity:'BathDeliveryOrder',entityId:order.id,description:`Entrega preparada: ${order.visit.pet.name}, ${lines.length} mercadoria(s) adicional(is).`}});
      return order;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }

  // Alteracoes permitidas apenas enquanto o pedido esta PREPARING.
  // Os produtos ainda nao sairam do estoque, por isso nao ha estorno nem nova baixa.
  async updatePreparing(id:string,data:{terminalCode:string;driverName:string;address:string;items:ItemInput[]},userId:string,ipAddress?:string) {
    if (!uuid.test(id)) throw new BadRequestException('Entrega invalida.');
    const driver = data?.driverName?.trim();
    const address = data?.address?.trim();
    if (!driver || driver.length > 120 || !address || address.length > 300) throw new BadRequestException('Preencha entregador e endereco validos.');
    if (!Array.isArray(data.items) || data.items.length > 30 || new Set(data.items.map(i=>i.productId)).size !== data.items.length || data.items.some(i=>!uuid.test(i.productId||''))) throw new BadRequestException('Lista de produtos invalida.');
    return this.db.$transaction(async tx=>{
      const session = await this.cashSession(tx, data.terminalCode, userId);
      const order=await tx.bathDeliveryOrder.findUnique({where:{id},include:{visit:{include:{lines:true}}}});
      if (!order) throw new NotFoundException('Entrega nao encontrada.');
      if (!this.belongsToSession(order.visit,session)) throw new ConflictException('Entrega pertence a outro caixa.');
      if (order.status !== 'PREPARING' || order.saleId || order.visit.saleId) throw new ConflictException('Somente pedidos em preparacao podem ser alterados.');
      // Trava o pedido para impedir edicao concorrente com despacho.
      const lock=await tx.bathDeliveryOrder.updateMany({where:{id,status:'PREPARING',saleId:null},data:{driverName:driver,address}});
      if(lock.count !== 1) throw new ConflictException('Pedido ja foi enviado ou pago.');
      const products=await tx.product.findMany({where:{id:{in:data.items.map(i=>i.productId)}},select:{id:true,name:true,active:true,isService:true,controlStock:true,salePrice:true,saleType:true}});
      const byId=new Map(products.map(p=>[p.id,p]));
      const lines=data.items.map(i=>{
        const p=byId.get(i.productId);
        if(!p || !p.active || !p.controlStock || p.isService) throw new BadRequestException('Selecione mercadorias fisicas ativas.');
        if(order.visit.lines.some(l=>l.productId===i.productId)) throw new BadRequestException('Servico duplicado como produto extra.');
        if(!/^\d{1,8}(\.\d{1,3})?$/.test(i.quantity)) throw new BadRequestException('Quantidade invalida.');
        const q=new Prisma.Decimal(i.quantity);
        if(q.lte(0)||(p.saleType==='UNIT'&&!q.isInteger())) throw new BadRequestException('Quantidade invalida para o produto.');
        if(p.salePrice.lte(0)) throw new BadRequestException('Produto sem preco de venda.');
        return {productId:p.id,name:p.name,quantity:q,unitPrice:p.salePrice};
      });
      await tx.bathDeliveryItem.deleteMany({where:{orderId:id}});
      if(lines.length) await tx.bathDeliveryItem.createMany({data:lines.map(l=>({...l,orderId:id}))});
      await tx.auditLog.create({data:{userId,ipAddress,action:'BATH_DELIVERY_UPDATED',entity:'BathDeliveryOrder',entityId:id,description:`Pedido em preparacao atualizado com ${lines.length} mercadoria(s).`}});
      return tx.bathDeliveryOrder.findUniqueOrThrow({where:{id},include});
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }

  async dispatch(id:string,terminalCode:string,userId:string,ipAddress?:string) {
    return this.db.$transaction(async tx=>{
      const session = await this.cashSession(tx, terminalCode, userId);
      const order=await tx.bathDeliveryOrder.findUnique({where:{id},include:{items:true,visit:true}});
      if(!order) throw new NotFoundException('Entrega não encontrada.');
      if (!this.belongsToSession(order.visit,session)) throw new ConflictException('Entrega pertence a outro caixa.');
      if(order.status!=='PREPARING'||order.visit.status!=='READY'||order.visit.saleId) throw new ConflictException('Entrega não está pronta para saída.');
      // A mercadoria sai fisicamente agora. É baixada uma única vez, nunca no recebimento.
      for (const item of order.items) {
        const product=await tx.product.findUnique({where:{id:item.productId}});
        if(!product||!product.active||!product.controlStock) throw new ConflictException(`Produto ${item.name} indisponível.`);
        const after=product.currentStock.minus(item.quantity);
        if(after.lt(0)) throw new BadRequestException(`Saldo insuficiente para ${item.name}.`);
        const changed=await tx.product.updateMany({where:{id:product.id,active:true,controlStock:true,currentStock:{gte:item.quantity}},data:{currentStock:{decrement:item.quantity}}});
        if(changed.count!==1) throw new ConflictException('Estoque alterado por outra operação.');
        await tx.stockMovement.create({data:{productId:product.id,userId,type:'EXIT',quantity:item.quantity.neg(),previousStock:product.currentStock,newStock:after,unitCost:product.costPrice,operationId:order.id,reason:'Saída para entrega de banho e tosa',observations:`Pedido de entrega ${order.id}`}});
      }
      const changed=await tx.bathDeliveryOrder.updateMany({where:{id,status:'PREPARING'},data:{status:'OUT_FOR_DELIVERY',dispatchedAt:new Date()}});
      if(changed.count!==1) throw new ConflictException('Entrega já despachada.');
      await tx.bathVisit.update({where:{id:order.visitId},data:{bayId:null}});
      await tx.auditLog.create({data:{userId,ipAddress,action:'BATH_DELIVERY_DISPATCHED',entity:'BathDeliveryOrder',entityId:id,description:`Pet saiu para entrega; baia liberada. ${order.items.length} mercadoria(s) baixada(s) do estoque.`}});
      return tx.bathDeliveryOrder.findUniqueOrThrow({where:{id},include});
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }

  async confirm(id:string,data:{terminalCode:string;recipient?:string;notes?:string},userId:string,ipAddress?:string) {
    if((data?.recipient?.length||0)>120||(data?.notes?.length||0)>500) throw new BadRequestException('Informações da entrega muito longas.');
    return this.db.$transaction(async tx=>{
      const session = await this.cashSession(tx, data.terminalCode, userId);
      const order=await tx.bathDeliveryOrder.findUnique({where:{id},include:{visit:true}});
      if(!order) throw new NotFoundException('Entrega não encontrada.');
      if (!this.belongsToSession(order.visit,session)) throw new ConflictException('Entrega pertence a outro caixa.');
      if(order.status!=='OUT_FOR_DELIVERY') throw new ConflictException('Entrega não está em rota.');
      const changed=await tx.bathDeliveryOrder.updateMany({where:{id,status:'OUT_FOR_DELIVERY'},data:{status:'DELIVERED',deliveredAt:new Date(),deliveredByName:data?.recipient?.trim()||null,deliveryNotes:data?.notes?.trim()||null}});
      if(changed.count!==1) throw new ConflictException('Entrega já confirmada.');
      // O pagamento é independente. Se já foi pago, pode fechar o atendimento.
      if(order.saleId) await tx.bathVisit.update({where:{id:order.visitId},data:{status:'DELIVERED',deliveredAt:new Date(),bayId:null}});
      await tx.auditLog.create({data:{userId,ipAddress,action:'BATH_DELIVERY_CONFIRMED',entity:'BathDeliveryOrder',entityId:id,description:`Entrega confirmada. ${order.saleId?'Pagamento já registrado.':'Pagamento ainda pendente.'}`}});
      return tx.bathDeliveryOrder.findUniqueOrThrow({where:{id},include});
    });
  }
}
