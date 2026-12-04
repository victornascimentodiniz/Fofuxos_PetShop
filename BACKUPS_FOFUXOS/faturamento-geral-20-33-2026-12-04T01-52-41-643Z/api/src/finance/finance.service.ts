import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateFinancialEntryDto, LinkPurchaseDto, SettleFinancialEntryDto } from './dto/finance.dto';

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}
  forbidden(): never { throw new ForbiddenException('Seu perfil não permite este tipo de lançamento.'); }
  private date(raw: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new BadRequestException('Data inválida.');
    const date = new Date(`${raw}T12:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== raw) throw new BadRequestException('Data inválida.');
    return date;
  }
  private amount(raw: string): Prisma.Decimal {
    const amount = new Prisma.Decimal(raw);
    if (!amount.isFinite() || amount.lte(0) || amount.gte('100000000000000') || amount.decimalPlaces() > 2) throw new BadRequestException('Valor inválido.');
    return amount;
  }
  private readonly select = {
    id:true, type:true, status:true, description:true, category:true, amount:true, dueDate:true, paidAt:true,
    paymentMethod:true, notes:true, purchaseId:true, createdAt:true, createdById:true, settledById:true,
    purchase: { select: { number: true, supplier: { select: { name: true } } } },
  } as const;
  async list(type?: string, status?: string, rawPage?: string) {
    if (type && !['PAYABLE','RECEIVABLE'].includes(type)) throw new BadRequestException('Tipo inválido.');
    if (status && !['OPEN','PAID','CANCELLED'].includes(status)) throw new BadRequestException('Situação inválida.');
    const page = Number(rawPage ?? '1');
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) throw new BadRequestException('Página inválida.');
    const where: Prisma.FinancialEntryWhereInput = {
      ...(type ? { type: type as 'PAYABLE'|'RECEIVABLE' } : {}),
      ...(status ? { status: status as 'OPEN'|'PAID'|'CANCELLED' } : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.financialEntry.findMany({ where, select: this.select, orderBy: [{ dueDate: 'asc' },{ createdAt:'desc' }], take: 20, skip: (page-1)*20 }),
      this.prisma.financialEntry.count({ where }),
    ]);
    return { data, pagination: { page, total, totalPages: Math.max(1, Math.ceil(total/20)) } };
  }
  async summary() {
    const groups = await this.prisma.financialEntry.groupBy({ by:['type','status'], _sum:{amount:true}, _count:{_all:true} });
    return groups.map(group=>({ type:group.type, status:group.status, total:group._sum.amount?.toString() ?? '0', count:group._count._all }));
  }
  async eligiblePurchases() {
    return this.prisma.purchase.findMany({ where: { status: { not: 'CANCELLED' }, financialEntry: { is: null } },
      select: { id:true, number:true, totalAmount:true, supplier:{select:{name:true}} }, orderBy:{createdAt:'desc'}, take:100 });
  }
  async create(dto: CreateFinancialEntryDto, userId: string, ipAddress?: string) {
    const desc = dto.description?.trim();
    if (!desc || desc.length < 3) throw new BadRequestException('Descrição precisa ter pelo menos 3 caracteres.');
    const result = await this.prisma.$transaction(async tx=>{
      const item = await tx.financialEntry.create({ data: {
        type:dto.type, description:desc, category:dto.category?.trim() || null,
        amount:this.amount(dto.amount), dueDate:this.date(dto.dueDate), notes:dto.notes?.trim() || null,
        createdById:userId,
      }, select:{id:true} });
      await tx.auditLog.create({data:{userId, action:'FINANCE_CREATE', entity:'FinancialEntry', entityId:item.id, description:`Lançamento ${dto.type} criado: ${desc}.`, ipAddress}});
      return item;
    });
    return this.prisma.financialEntry.findUniqueOrThrow({where:{id:result.id},select:this.select});
  }
  async fromPurchase(purchaseId: string, dto: LinkPurchaseDto, userId: string, ipAddress?: string) {
    const dueDate = this.date(dto.dueDate);
    try {
      const created = await this.prisma.$transaction(async tx=>{
        const p = await tx.purchase.findUnique({where:{id:purchaseId},select:{id:true,number:true,status:true,totalAmount:true,supplier:{select:{name:true}}}});
        if (!p) throw new NotFoundException('Compra não encontrada.');
        if (p.status === 'CANCELLED') throw new BadRequestException('Compra cancelada não pode gerar conta.');
        if (p.totalAmount.lte(0)) throw new BadRequestException('Compra com total inválido.');
        const item = await tx.financialEntry.create({data:{type:'PAYABLE',description:`Compra #${p.number} - ${p.supplier.name}`.slice(0,200),category:'Compras',amount:p.totalAmount,dueDate,purchaseId,createdById:userId},select:{id:true}});
        await tx.auditLog.create({data:{userId,action:'FINANCE_PURCHASE_LINK',entity:'FinancialEntry',entityId:item.id,description:`Conta a pagar vinculada à compra #${p.number}.`,ipAddress}});
        return item;
      });
      return this.prisma.financialEntry.findUniqueOrThrow({where:{id:created.id},select:this.select});
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('Esta compra já possui uma conta a pagar.');
      throw e;
    }
  }
  async settle(id: string, dto: SettleFinancialEntryDto, userId: string, ipAddress?: string) {
    const method = dto.paymentMethod?.trim() || null;
    const result = await this.prisma.$transaction(async tx=>{
      const updated = await tx.financialEntry.updateMany({where:{id,status:'OPEN'},data:{status:'PAID',paidAt:new Date(),paymentMethod:method,settledById:userId}});
      if (!updated.count) {
        const old = await tx.financialEntry.findUnique({where:{id},select:{status:true}});
        if (!old) throw new NotFoundException('Lançamento não encontrado.');
        throw new ConflictException('Somente lançamentos em aberto podem ser baixados.');
      }
      await tx.auditLog.create({data:{userId,action:'FINANCE_SETTLE',entity:'FinancialEntry',entityId:id,description:'Baixa financeira confirmada.',ipAddress}});
      return tx.financialEntry.findUniqueOrThrow({where:{id},select:this.select});
    });
    return result;
  }
  async cancel(id: string, userId: string, ipAddress?: string) {
    return this.prisma.$transaction(async tx=>{
      const updated = await tx.financialEntry.updateMany({where:{id,status:'OPEN'},data:{status:'CANCELLED'}});
      if (!updated.count) {
        const old = await tx.financialEntry.findUnique({where:{id},select:{status:true}});
        if (!old) throw new NotFoundException('Lançamento não encontrado.');
        throw new ConflictException('Somente lançamentos em aberto podem ser cancelados.');
      }
      await tx.auditLog.create({data:{userId,action:'FINANCE_CANCEL',entity:'FinancialEntry',entityId:id,description:'Lançamento cancelado.',ipAddress}});
      return tx.financialEntry.findUniqueOrThrow({where:{id},select:this.select});
    });
  }
}
