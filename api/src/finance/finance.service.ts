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
  // FOFUXOS-20.33: Faturamento Geral — somente leitura.
  async generalReport(start?: string, end?: string) {
    const invalidPeriod = () => { throw new BadRequestException('Informe datas válidas (AAAA-MM-DD) em um período de até 366 dias.'); };
    const parseDate = (value?: string): Date => {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
      if (!match) return invalidPeriod();
      const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
      if (date.toISOString().slice(0, 10) !== value) return invalidPeriod();
      return date;
    };
    const firstDay = parseDate(start);
    const lastDay = parseDate(end);
    const difference = lastDay.getTime() - firstDay.getTime();
    if (difference < 0 || difference >= 366 * 86400000) invalidPeriod();

    // Valores do campo DATE são comparados em UTC; timestamps correspondem ao dia de São Paulo.
    const dateWindow = {
      gte: firstDay,
      lt: new Date(lastDay.getTime() + 86400000),
    };
    const timestampWindow = {
      gte: new Date(`${start}T00:00:00-03:00`),
      lt: new Date(new Date(`${end}T00:00:00-03:00`).getTime() + 86400000),
    };

    const [sales, pdvPayments, otherReceipts, settledPayables, openReceivables, openPayables] = await Promise.all([
      this.prisma.sale.aggregate({
        where: { status: 'COMPLETED', createdAt: timestampWindow },
        _sum: { subtotal: true, discountAmount: true, totalAmount: true }, _count: { _all: true },
      }),
      this.prisma.salePayment.aggregate({
        where: { createdAt: timestampWindow, sale: { status: 'COMPLETED' } },
        _sum: { amount: true },
      }),
      this.prisma.financialEntry.aggregate({
        where: { type: 'RECEIVABLE', status: 'PAID', paidAt: timestampWindow },
        _sum: { amount: true },
      }),
      this.prisma.financialEntry.aggregate({
        where: { type: 'PAYABLE', status: 'PAID', paidAt: timestampWindow },
        _sum: { amount: true },
      }),
      this.prisma.financialEntry.aggregate({
        where: { type: 'RECEIVABLE', status: 'OPEN', dueDate: dateWindow },
        _sum: { amount: true }, _count: { _all: true },
      }),
      this.prisma.financialEntry.aggregate({
        where: { type: 'PAYABLE', status: 'OPEN', dueDate: dateWindow },
        _sum: { amount: true }, _count: { _all: true },
      }),
    ]);
    const decimal = (value: Prisma.Decimal | null | undefined) => value ?? new Prisma.Decimal(0);
    const asMoney = (value: Prisma.Decimal | null | undefined) => decimal(value).toFixed(2);
    const received = decimal(pdvPayments._sum.amount).add(decimal(otherReceipts._sum.amount));
    const paid = decimal(settledPayables._sum.amount);
    return {
      period: { start, end },
      sales: {
        gross: asMoney(sales._sum.subtotal),
        discounts: asMoney(sales._sum.discountAmount),
        net: asMoney(sales._sum.totalAmount),
        count: sales._count._all,
      },
      receipts: {
        pdv: asMoney(pdvPayments._sum.amount),
        financial: asMoney(otherReceipts._sum.amount),
        total: received.toFixed(2),
      },
      receivables: { openDue: asMoney(openReceivables._sum.amount), count: openReceivables._count._all },
      payables: {
        openDue: asMoney(openPayables._sum.amount),
        count: openPayables._count._all,
        paid: paid.toFixed(2),
      },
      cashFlow: { net: received.sub(paid).toFixed(2) },
      notes: [
        'Faturamento inclui somente vendas concluídas e não é somado aos recebimentos.',
        'Recebimentos do PDV correspondem aos pagamentos registrados, sem conciliação de operadora/banco.',
        'Contas em aberto consideram vencimento dentro do período e situação atual.',
        'Contas manuais não possuem vínculo automático com vendas no modelo atual: não recadastre no financeiro um recebimento já contabilizado pelo PDV.',
      ],
    };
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
