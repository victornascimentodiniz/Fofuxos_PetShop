import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, BathVisitStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SuppliesService } from '../supplies/supplies.service';
import {
  standardBathServiceKeys as serviceKeys, isCustomBathServiceKey, isBathServiceBinding,
  resolveBathServiceSelection, buildBathServiceCatalog, buildBathServiceOptions,
} from './bath-service-catalog';

export interface VisitDto {
  petId: string;
  bayId?: string | null;
  bath?: boolean;
  grooming?: boolean;
  nails?: boolean;
  perfume?: boolean;
  ears?: boolean;
  hydration?: boolean;
  // Novo contrato: seleção dinâmica. As opções booleanas antigas continuam aceitas.
  serviceKeys?: string[];
  notes?: string;
  size?: string; // exigido somente quando peso do pet não está cadastrado
  terminalCode: string;
  fulfillmentMode?: 'PICKUP' | 'DELIVERY';
}
export interface VisitStatusDto { status: BathVisitStatus; bayId?: string | null }
export interface TransferBayDto { terminalCode: string; fromBayId: string | null; toBayId: string | null }
export interface ConsumptionDto { requestKey: string; productId: string; quantityMl: number }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sizes = ['SMALL','MEDIUM','LARGE','GIANT'] as const;
const speciesOptions = ['DOG','CAT'] as const;
function normalizedSpecies(value: string): 'DOG' | 'CAT' {
  const v = value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (['dog','cao','caes','cachorro','canino','canina'].includes(v)) return 'DOG';
  if (['cat','gato','gata','felino','felina'].includes(v)) return 'CAT';
  throw new BadRequestException('Espécie do pet não reconhecida para precificação: configure Cão ou Gato no cadastro.');
}
function validPrice(v: unknown): Prisma.Decimal {
  if (typeof v !== 'string' && typeof v !== 'number') throw new BadRequestException('Preço inválido.');
  let n: Prisma.Decimal;
  try { n = new Prisma.Decimal(v); } catch { throw new BadRequestException('Preço inválido.'); }
  if (!n.isFinite() || n.lte(0) || n.gt(999999) || n.decimalPlaces() > 2) throw new BadRequestException('Preço deve ser maior que zero, com até 2 casas decimais.');
  return n;
}
function petSize(weight: Prisma.Decimal | null): string | null {
  if (weight == null) return null;
  return weight.lte(10) ? 'SMALL' : weight.lte(25) ? 'MEDIUM' : weight.lte(40) ? 'LARGE' : 'GIANT';
}
const occupied: BathVisitStatus[] = ['WAITING','IN_PROGRESS','READY'];
const visitInclude = { pet: { include: { customer: { select: { id: true, name: true, phone: true } } } },
  bay: true, lines: { orderBy: { createdAt: 'asc' as const } }, sale: { select: { id: true, number: true, totalAmount: true } }, consumptions: { include: { product: { select: { name: true, unit: true } } }, orderBy: { createdAt: 'desc' as const } },
  createdBy: { select: { name: true } } } as const;
const activeTransitions: Record<BathVisitStatus, BathVisitStatus[]> = {
  WAITING: ['IN_PROGRESS','CANCELLED'],
  IN_PROGRESS: ['READY','CANCELLED'],
  READY: ['DELIVERED','IN_PROGRESS'],
  DELIVERED: [], CANCELLED: [],
};

@Injectable()
export class BathService {
  constructor(private readonly db: PrismaService, private readonly supplies: SuppliesService) {}

  private async currentCash(terminalCode: string, userId?: string) {
    if (!/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(terminalCode || '')) throw new BadRequestException('Terminal de caixa inválido.');
    const cash = await this.db.cashSession.findFirst({ where: { terminalCode, status: 'OPEN' } });
    if (!cash) return null;
    if (userId && cash.openedById !== userId) throw new ConflictException('O caixa pertence a outro operador.');
    return cash;
  }

  async board(terminalCode?: string) {
    const session = terminalCode ? await this.currentCash(terminalCode) : null;
    const scope: Prisma.BathVisitWhereInput = terminalCode ? (session ? {
      OR: [{ cashSessionId: session.id }, { cashSessionId: null, createdAt: { gte: session.openedAt }, createdById: session.openedById }],
    } : { id: { in: [] } }) : {};
    const [bays, visits, activeOccupancy] = await Promise.all([
      this.db.bathBay.findMany({ where: { active: true }, orderBy: { number: 'asc' } }),
      this.db.bathVisit.findMany({ where: { ...scope, status: { in: occupied }, deliveryOrder: null }, include: visitInclude, orderBy: { createdAt: 'asc' } }),
      // A ocupação física é global; não expor dados de pets de outro caixa.
      this.db.bathVisit.findMany({ where: { bayId: { not: null }, status: { in: occupied } }, select: { bayId: true } }),
    ]);
    const occupiedBayIds = activeOccupancy.flatMap(entry => entry.bayId ? [entry.bayId] : []);
    return { bays, visits, occupiedBayIds };
  }

  async rates() {
    const [rates, products] = await Promise.all([
      this.db.bathServiceRate.findMany({ include: { product: { select: { name: true, salePrice: true, active: true, controlStock: true } } }, orderBy: [{ serviceKey: 'asc' }, { species: 'asc' }, { size: 'asc' }] }),
      this.db.product.findMany({ where: { active: true, controlStock: false, saleType: 'UNIT', unit: 'UN' }, select: { id: true, name: true, description: true, isService: true, salePrice: true }, orderBy: { name: 'asc' } }),
    ]);
    return { rates, products, services: buildBathServiceCatalog(products, rates) };
  }

  async serviceOptions() {
    const rates = await this.db.bathServiceRate.findMany({
      where: { active: true },
      include: { product: { select: { id: true, name: true, active: true, controlStock: true, unit: true, saleType: true, isService: true } } },
      orderBy: [{ species: 'asc' }, { size: 'asc' }],
    });
    return buildBathServiceOptions(rates);
  }

  private async rateProduct(tx: Prisma.TransactionClient, serviceKey: string, productId: string) {
    const product = await tx.product.findFirst({ where: { id: productId, active: true, controlStock: false, unit: 'UN', saleType: 'UNIT' } });
    if (!product || (isCustomBathServiceKey(serviceKey) && !product.isService)) {
      throw new BadRequestException('Vincule um serviço ativo do catálogo, por unidade e sem controle de estoque.');
    }
    // Um produto personalizado não pode também representar uma tarifa clássica.
    const conflict = await tx.bathServiceRate.findFirst({
      where: {
        productId,
        serviceKey: isCustomBathServiceKey(serviceKey)
          ? { not: serviceKey }
          : { not: serviceKey, startsWith: 'custom_' },
      },
      select: { serviceKey: true },
    });
    if (conflict) throw new ConflictException('Este produto já está configurado em outro tipo de serviço. Escolha o serviço existente.');
    return product;
  }

  async saveRateTable(data: { serviceKey: string; species: string; productId: string; prices: Record<string, string | number> }, userId: string, ipAddress?: string) {
    if (!data || !isBathServiceBinding(data.serviceKey, data.productId) || !speciesOptions.includes(data.species as typeof speciesOptions[number]) || !uuid.test(data.productId || '')) {
      throw new BadRequestException('Serviço, espécie ou produto inválido.');
    }
    if (!data.prices || typeof data.prices !== 'object' || Array.isArray(data.prices) || Object.keys(data.prices).sort().join(',') !== [...sizes].sort().join(',')) {
      throw new BadRequestException('Informe os quatro preços: pequeno, médio, grande e gigante.');
    }
    const parsed = sizes.map(size => ({ size, price: validPrice(data.prices[size]) }));
    return this.retry(() => this.db.$transaction(async tx => {
      const product = await this.rateProduct(tx, data.serviceKey, data.productId);
      const rates = [];
      for (const { size, price } of parsed) {
        rates.push(await tx.bathServiceRate.upsert({ where: { serviceKey_species_size: { serviceKey: data.serviceKey, species: data.species, size } },
          create: { serviceKey: data.serviceKey, species: data.species, size, productId: data.productId, unitPrice: price },
          update: { productId: data.productId, unitPrice: price, active: true } }));
      }
      await tx.auditLog.create({ data: { userId, ipAddress, action: 'BATH_RATE_UPDATED', entity: 'BathServiceRate',
        description: `Tabela de ${data.serviceKey}/${data.species} atualizada (4 portes) para o serviço ${product.name}.` } });
      return { rates };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async setRate(data: { serviceKey: string; species?: string; size: string; productId: string; price?: string | number }, userId: string, ipAddress?: string) {
    const species = data?.species ?? 'DOG';
    if (!data || !isBathServiceBinding(data.serviceKey, data.productId) || !speciesOptions.includes(species as typeof speciesOptions[number]) || !sizes.includes(data.size as typeof sizes[number]) || !uuid.test(data.productId || '')) {
      throw new BadRequestException('Serviço, espécie, porte ou produto inválido.');
    }
    return this.retry(() => this.db.$transaction(async tx => {
      const product = await this.rateProduct(tx, data.serviceKey, data.productId);
      const price = validPrice(data.price ?? product.salePrice.toString());
      const rate = await tx.bathServiceRate.upsert({ where: { serviceKey_species_size: { serviceKey: data.serviceKey, species, size: data.size } },
        create: { serviceKey: data.serviceKey, species, size: data.size, productId: data.productId, unitPrice: price },
        update: { productId: data.productId, unitPrice: price, active: true } });
      await tx.auditLog.create({ data: { userId, ipAddress, action: 'BATH_RATE_UPDATED', entity: 'BathServiceRate', entityId: rate.id,
        description: `Tarifa ${data.serviceKey}/${species}/${data.size} de ${product.name} configurada em R$ ${price.toFixed(2)}.` } });
      return rate;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  /**
   * Configuração única da quantidade de baias físicas.
   * Mantém os IDs e históricos existentes. Os números são sempre 1..count.
   * Baias acima do limite são desativadas (nunca excluídas).
   */
  async configureBays(data: { count: number }, userId: string, ipAddress?: string) {
    const count = data?.count;
    if (!Number.isInteger(count) || count < 1 || count > 999) {
      throw new BadRequestException('Informe a quantidade de baias entre 1 e 999.');
    }
    return this.retry(() => this.db.$transaction(async tx => {
      // Validar ANTES de modificar qualquer registro. Protege pets em atendimento.
      const beyond = await tx.bathBay.findMany({
        where: { active: true, number: { gt: count } },
        select: { id: true, number: true },
        orderBy: { number: 'asc' },
      });
      if (beyond.length) {
        const inUse = await tx.bathVisit.findFirst({
          where: { bayId: { in: beyond.map(b => b.id) }, status: { in: occupied } },
          select: { bay: { select: { number: true } } },
          orderBy: { createdAt: 'asc' },
        });
        if (inUse?.bay) {
          throw new ConflictException(`Não é possível reduzir: a baia ${String(inUse.bay.number).padStart(2, '0')} possui um pet em atendimento. Libere essa baia primeiro.`);
        }
      }

      const current = await tx.bathBay.findMany({
        where: { number: { lte: count } }, select: { number: true },
      });
      const existing = new Set(current.map(b => b.number));
      const missing = Array.from({ length: count }, (_, i) => i + 1).filter(n => !existing.has(n));
      if (missing.length) {
        await tx.bathBay.createMany({ data: missing.map(number => ({ number, active: true })) });
      }
      // Reativar baias já existentes e padronizar sem nome editável.
      await tx.bathBay.updateMany({
        where: { number: { lte: count } },
        data: { active: true, name: null },
      });
      // Não apagar: atendimentos antigos mantêm a relação com a baia.
      await tx.bathBay.updateMany({
        where: { active: true, number: { gt: count } },
        data: { active: false },
      });
      await tx.auditLog.create({ data: {
        userId, ipAddress, action: 'BATH_BAYS_CONFIGURED', entity: 'BathBay',
        description: `Quantidade de baias configurada: ${count}. Numeração automática de 1 a ${count}.`,
      } });
      return {
        count,
        bays: await tx.bathBay.findMany({ where: { active: true }, orderBy: { number: 'asc' } }),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async readyForCheckout(terminalCode?: string, mode?: string) {
    const session = terminalCode ? await this.currentCash(terminalCode) : null;
    if (terminalCode && !session) return [];
    const scope: Prisma.BathVisitWhereInput = session ? {
      OR: [{ cashSessionId: session.id }, { cashSessionId: null, createdAt: { gte: session.openedAt }, createdById: session.openedById }],
    } : {};
    const fulfillmentMode = mode === 'DELIVERY' ? 'DELIVERY' : 'PICKUP';
    return this.db.bathVisit.findMany({ where: { ...scope, status: 'READY', fulfillmentMode, saleId: null, deliveryOrder: null },
      include: { pet: { include: { customer: { select: { name: true, address: true, number: true, neighborhood: true, city: true, state: true, zipCode: true } } } }, lines: true },
      orderBy: { readyAt: 'asc' }, take: 100 });
  }

  async findPets(search?: string) {
    const term = search?.trim().slice(0, 100);
    return this.db.pet.findMany({ where: { active: true, customer: { active: true },
      ...(term ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { customer: { name: { contains: term, mode: 'insensitive' } } }] } : {}) },
      select: { id: true, name: true, species: true, breed: true, weightKg: true, coat: true, allergies: true, careNotes: true,
        customer: { select: { name: true, phone: true } } }, take: 60, orderBy: { name: 'asc' } });
  }

  async findProducts(search?: string) {
    const term = search?.trim().slice(0, 100);
    return this.db.product.findMany({ where: { active: true, controlStock: true, unit: { in: ['L','ML'] },
      ...(term ? { name: { contains: term, mode: 'insensitive' } } : {}) },
      select: { id: true, name: true, unit: true, currentStock: true, costPrice: true },
      take: 100, orderBy: { name: 'asc' } });
  }

  async create(data: VisitDto, userId: string, ipAddress?: string) {
    if (!data || typeof data.petId !== 'string' || !uuid.test(data.petId)) throw new BadRequestException('Selecione um pet cadastrado.');
    if (!['PICKUP', 'DELIVERY'].includes(data.fulfillmentMode ?? 'PICKUP')) throw new BadRequestException('Escolha retirada no balcão ou entrega externa.');
    if (typeof data.terminalCode !== 'string') throw new BadRequestException('Terminal não informado.');
    if (data.bayId != null && (typeof data.bayId !== 'string' || !uuid.test(data.bayId))) throw new BadRequestException('Baia inválida.');
    if (data.notes != null && (typeof data.notes !== 'string' || data.notes.length > 2000)) throw new BadRequestException('Observações inválidas.');
    for (const key of serviceKeys) if (data[key] !== undefined && typeof data[key] !== 'boolean') throw new BadRequestException(`Opção ${key} inválida.`);
    const selected = resolveBathServiceSelection(data);
    if (!selected) throw new BadRequestException('Selecione entre 1 e 50 serviços válidos, sem repetir.');
    return this.retry(async () => this.db.$transaction(async tx => {
      const session = await tx.cashSession.findFirst({ where: { terminalCode: data.terminalCode, status: 'OPEN' } });
      if (!session || session.openedById !== userId) throw new ConflictException('Abra seu próprio caixa antes de cadastrar atendimentos.');
      const pet = await tx.pet.findFirst({ where: { id: data.petId, active: true, customer: { active: true } } });
      if (!pet) throw new NotFoundException('Pet não encontrado ou inativo.');
      if (data.bayId) {
        const bay = await tx.bathBay.findFirst({ where: { id: data.bayId, active: true } });
        if (!bay) throw new NotFoundException('Baia indisponível.');
      }
      const size = petSize(pet.weightKg) ?? data.size;
      if (!size || !sizes.includes(size as typeof sizes[number])) throw new BadRequestException('Informe o peso do pet ou selecione o porte antes de abrir o atendimento.');
      const rates = await tx.bathServiceRate.findMany({ where: { size, species: normalizedSpecies(pet.species), serviceKey: { in: [...selected] }, active: true },
        include: { product: { select: { id: true, name: true, salePrice: true, active: true, controlStock: true, unit: true, saleType: true, isService: true } } } });
      const mapped = new Map(rates.map(rate => [rate.serviceKey, rate]));
      const missing = selected.filter(key => !mapped.has(key));
      if (missing.length) throw new BadRequestException('Um ou mais serviços não têm preço para esta espécie e porte. Atualize as opções ou configure a tabela no Gerencial Web.');
      const lines = selected.map(key => {
        const rate = mapped.get(key)!; const p = rate.product;
        if (!p.active || p.controlStock || p.unit !== 'UN' || p.saleType !== 'UNIT' ||
          !isBathServiceBinding(key, p.id) || (isCustomBathServiceKey(key) && !p.isService)) {
          throw new BadRequestException(`Serviço ${p.name} está indisponível ou possui controle de estoque.`);
        }
        return { serviceKey: key, productId: p.id, name: p.name, unitPrice: rate.unitPrice };
      });
      if (new Set(lines.map(l => l.productId)).size !== lines.length) {
        throw new BadRequestException('Cada serviço selecionado precisa estar vinculado a um produto diferente.');
      }
      const visit = await tx.bathVisit.create({ data: { petId: data.petId, bayId: data.bayId || null,
        cashSessionId: session.id, sizeAtService: size, fulfillmentMode: data.fulfillmentMode ?? 'PICKUP',
        status: 'IN_PROGRESS', startedAt: new Date(),
        bath: selected.includes('bath'), grooming: selected.includes('grooming'), nails: selected.includes('nails'), perfume: selected.includes('perfume'),
        ears: selected.includes('ears'), hydration: selected.includes('hydration'), notes: data.notes?.trim() || null, createdById: userId,
        lines: { create: lines } } });
      await tx.auditLog.create({ data: { userId, ipAddress, action: 'BATH_VISIT_CREATE', entity: 'BathVisit', entityId: visit.id,
        description: `Atendimento de ${pet.name} registrado e iniciado automaticamente.` } });
      return visit;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async setFulfillment(id: string, data: { terminalCode: string; fulfillmentMode: 'PICKUP' | 'DELIVERY' }, userId: string, ipAddress?: string) {
    if (!['PICKUP', 'DELIVERY'].includes(data?.fulfillmentMode)) throw new BadRequestException('Modalidade inválida.');
    const session = await this.currentCash(data.terminalCode, userId);
    if (!session) throw new ConflictException('Abra o caixa antes de alterar o atendimento.');
    return this.retry(() => this.db.$transaction(async tx => {
      const visit = await tx.bathVisit.findUnique({ where: { id }, include: { deliveryOrder: true } });
      if (!visit || (visit.cashSessionId !== session.id && !(visit.cashSessionId === null && visit.createdAt >= session.openedAt && visit.createdById === session.openedById))) throw new NotFoundException('Atendimento não pertence ao caixa atual.');
      if (visit.saleId || visit.deliveryOrder || ['DELIVERED','CANCELLED'].includes(visit.status)) throw new ConflictException('Não é permitido alterar a modalidade de um atendimento já enviado, pago ou finalizado.');
      const saved = await tx.bathVisit.update({ where: { id }, data: { fulfillmentMode: data.fulfillmentMode } });
      await tx.auditLog.create({ data: { userId, ipAddress, action: 'BATH_FULFILLMENT_CHANGED', entity: 'BathVisit', entityId: id, description: `Modalidade: ${data.fulfillmentMode}.` } });
      return saved;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async priceExistingVisit(id: string, requestedSize: string | undefined, userId: string, ipAddress?: string) {
    return this.retry(async () => this.db.$transaction(async tx => {
      const visit = await tx.bathVisit.findUnique({ where: { id }, include: { pet: true, lines: true } });
      if (!visit) throw new NotFoundException('Atendimento não encontrado.');
      if (visit.saleId || visit.status === 'DELIVERED' || visit.status === 'CANCELLED') throw new BadRequestException('Atendimento encerrado ou pago.');
      if (visit.lines.length) throw new ConflictException('Este atendimento já possui preços registrados.');
      const size = petSize(visit.pet.weightKg) ?? requestedSize;
      if (!size || !sizes.includes(size as typeof sizes[number])) throw new BadRequestException('Informe o porte válido (SMALL, MEDIUM, LARGE ou GIANT).');
      const keys = serviceKeys.filter(key => visit[key]);
      const rates = await tx.bathServiceRate.findMany({ where: { size, species: normalizedSpecies(visit.pet.species), serviceKey: { in: [...keys] }, active: true }, include: { product: true } });
      const byKey = new Map(rates.map(rate => [rate.serviceKey, rate]));
      if (keys.some(key => !byKey.has(key))) throw new BadRequestException('Configure a tabela de preços de todos os serviços deste atendimento.');
      const products = keys.map(key => byKey.get(key)!.product);
      if (new Set(products.map(p => p.id)).size !== keys.length) throw new BadRequestException('Os serviços deste atendimento devem apontar para produtos diferentes.');
      for (const product of products) {
        if (!product.active || product.controlStock || product.unit !== 'UN' || product.saleType !== 'UNIT') throw new BadRequestException('Serviço indisponível na tabela de preços.');
      }
      await tx.bathVisit.update({ where: { id }, data: { sizeAtService: size } });
      await tx.bathVisitLine.createMany({ data: keys.map((key, i) => ({ visitId: id, productId: products[i].id, name: products[i].name, serviceKey: key, unitPrice: byKey.get(key)!.unitPrice })) });
      await tx.auditLog.create({ data: { userId, ipAddress, action: 'BATH_VISIT_PRICED', entity: 'BathVisit', entityId: id, description: `Preços registrados para atendimento existente, porte ${size}.` } });
      return tx.bathVisit.findUniqueOrThrow({ where: { id }, include: { lines: true } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  /** Muda exclusivamente a baia, sem refazer o atendimento ou o consumo. */
  async transferBay(id: string, data: TransferBayDto, userId: string, ipAddress?: string) {
    const validBayId = (value: unknown): value is string | null => value === null || (typeof value === 'string' && uuid.test(value));
    if (!data || !validBayId(data.fromBayId) || !validBayId(data.toBayId)) {
      throw new BadRequestException('Informe a baia de origem e a baia de destino.');
    }
    if (typeof data.terminalCode !== 'string' || !/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(data.terminalCode)) {
      throw new BadRequestException('Terminal de caixa inválido.');
    }
    if (data.fromBayId === data.toBayId) throw new BadRequestException('Escolha uma baia diferente da atual.');

    return this.retry(() => this.db.$transaction(async tx => {
      const session = await tx.cashSession.findFirst({ where: { terminalCode: data.terminalCode, status: 'OPEN' } });
      if (!session || session.openedById !== userId) throw new ConflictException('Abra seu próprio caixa antes de transferir uma baia.');
      const visit = await tx.bathVisit.findUnique({ where: { id }, include: {
        bay: { select: { number: true } }, pet: { select: { name: true } }, deliveryOrder: { select: { id: true } },
      } });
      if (!visit || (visit.cashSessionId !== session.id && !(visit.cashSessionId === null && visit.createdAt >= session.openedAt && visit.createdById === session.openedById))) {
        throw new NotFoundException('Atendimento não pertence ao caixa atual.');
      }
      if (!occupied.includes(visit.status) || visit.deliveryOrder) {
        throw new ConflictException('Este atendimento não está mais disponível para transferência.');
      }
      if (visit.bayId !== data.fromBayId) throw new ConflictException('A baia de origem foi alterada. Atualize a tela e tente novamente.');
      const destination = data.toBayId ? await tx.bathBay.findFirst({
        where: { id: data.toBayId, active: true },
      }) : null;
      if (data.toBayId && !destination) throw new NotFoundException('Baia de destino indisponível.');
      if (destination && await tx.bathVisit.findFirst({
        where: { bayId: destination.id, status: { in: occupied }, id: { not: id } }, select: { id: true },
      })) throw new ConflictException('A baia de destino está ocupada. Escolha outra baia.');
      // O índice único parcial já existente protege contra ocupação simultânea.
      // A mesma transação grava a mudança e a auditoria. Nenhum status, horário,
      // serviço, valor, venda ou movimento de estoque é alterado.
      const saved = await tx.bathVisit.update({ where: { id }, data: { bayId: destination?.id ?? null } });
      const label = (bay: { number: number } | null) => bay ? `Baia ${String(bay.number).padStart(2, '0')}` : 'Sem baia';
      await tx.auditLog.create({ data: {
        userId, ipAddress, action: 'BATH_BAY_TRANSFERRED', entity: 'BathVisit', entityId: id,
        description: `${visit.pet.name}: ${label(visit.bay)} → ${label(destination)}.`,
      } });
      return saved;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async status(id: string, data: VisitStatusDto, userId: string, ipAddress?: string) {
    if (!data || !Object.values(BathVisitStatus).includes(data.status)) throw new BadRequestException('Status inválido.');
    if (data.bayId !== undefined && data.bayId !== null && (typeof data.bayId !== 'string' || !uuid.test(data.bayId))) throw new BadRequestException('Baia inválida.');
    return this.retry(async () => this.db.$transaction(async tx => {
      const previous = await tx.bathVisit.findUnique({ where: { id } });
      if (!previous) throw new NotFoundException('Atendimento não encontrado.');
      const isStatusChange = data.status !== previous.status;
      if (data.status === 'DELIVERED' && !previous.saleId) throw new BadRequestException('Registre o pagamento no caixa antes de finalizar a retirada no balcão. Para entrega externa, use Entregas e Recebimentos.');
      if (data.status === 'DELIVERED' && await tx.bathDeliveryOrder.findFirst({ where: { visitId: id, status: { not: 'DELIVERED' } } })) throw new BadRequestException('A entrega externa ainda não foi confirmada.');
      if (previous.saleId && data.status === 'IN_PROGRESS') throw new BadRequestException('Atendimento pago não pode ser retomado.');
      if (isStatusChange && !activeTransitions[previous.status].includes(data.status)) throw new BadRequestException('Transição de atendimento não permitida.');
      if (!isStatusChange && data.bayId === undefined) throw new BadRequestException('Nenhuma alteração informada.');
      if (data.bayId && occupied.includes(data.status)) {
        const bay = await tx.bathBay.findFirst({ where: { id: data.bayId, active: true } });
        if (!bay) throw new NotFoundException('Baia indisponível.');
      }
      if (isStatusChange && data.status === "READY" && previous.status === "IN_PROGRESS") {
        await this.supplies.consumeAutomatically(tx, previous, userId, ipAddress);
      }
      const saved = await tx.bathVisit.update({ where: { id }, data: { status: data.status,
        ...(data.bayId !== undefined ? { bayId: data.bayId } : {}),
        ...(data.status === 'IN_PROGRESS' && !previous.startedAt ? { startedAt: new Date() } : {}),
        ...(isStatusChange && data.status === 'READY' ? { readyAt: new Date() } : {}),
        ...(data.status === 'DELIVERED' ? { deliveredAt: new Date(), bayId: null } : {}),
        ...(data.status === 'CANCELLED' ? { cancelledAt: new Date(), bayId: null } : {}) } });
      await tx.auditLog.create({ data: { userId, ipAddress, action: 'BATH_VISIT_UPDATE', entity: 'BathVisit', entityId: id,
        description: `Atendimento alterado: ${previous.status} → ${saved.status}.` } });
      return saved;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async consume(id: string, data: ConsumptionDto, userId: string, ipAddress?: string) {
    if (!data || !uuid.test(data.requestKey || '') || !uuid.test(data.productId || '')) throw new BadRequestException('Produto ou identificador inválido.');
    let amount: Prisma.Decimal;
    try { amount = new Prisma.Decimal(data.quantityMl); } catch { throw new BadRequestException('Quantidade inválida.'); }
    if (!amount.isFinite() || amount.lte(0) || amount.decimalPlaces() > 3 || amount.gt(100000)) throw new BadRequestException('Quantidade deve ser maior que zero e no máximo 100.000 mL.');
    return this.retry(async () => this.db.$transaction(async tx => {
      const earlier = await tx.bathConsumption.findUnique({ where: { requestKey: data.requestKey } });
      if (earlier) {
        if (earlier.visitId !== id || earlier.productId !== data.productId || !earlier.quantityMl.eq(amount)) throw new ConflictException('Chave já utilizada em outra operação.');
        return earlier; // reenvio seguro, sem dupla baixa
      }
      const visit = await tx.bathVisit.findUnique({ where: { id } });
      if (!visit) throw new NotFoundException('Atendimento não encontrado.');
      if (visit.status !== 'IN_PROGRESS' && visit.status !== 'READY') throw new BadRequestException('Inicie o atendimento antes de registrar consumo.');
      const p = await tx.product.findUnique({ where: { id: data.productId } });
      if (!p || !p.active || !p.controlStock || (p.unit !== 'L' && p.unit !== 'ML')) throw new BadRequestException('Cadastre um insumo ativo controlado por estoque em L ou ML.');
      const decrement = p.unit === 'L' ? amount.div(1000) : amount;
      if (decrement.decimalPlaces() > 3) throw new BadRequestException('Quantidade excede a precisão do estoque. Para produtos em litros, use múltiplos de 1 mL.');
      if (p.currentStock.lt(decrement)) throw new BadRequestException(`Estoque insuficiente de ${p.name}.`);
      const changed = await tx.product.updateMany({ where: { id: p.id, currentStock: p.currentStock, active: true, controlStock: true },
        data: { currentStock: { decrement } } });
      if (changed.count !== 1) throw new ConflictException('Saldo alterado por outro operador. Tente novamente.');
      const consumption = await tx.bathConsumption.create({ data: { requestKey: data.requestKey, visitId: id,
        productId: p.id, userId, quantityMl: amount, stockQuantity: decrement, unitCost: p.costPrice, source: "MANUAL" } });
      await tx.stockMovement.create({ data: { productId: p.id, userId, type: 'EXIT', quantity: decrement.neg(),
        previousStock: p.currentStock, newStock: p.currentStock.minus(decrement), unitCost: p.costPrice,
        operationId: consumption.id, reason: 'Consumo em banho e tosa', observations: `Atendimento ${id}; ${amount.toString()} mL de ${p.name}` } });
      await tx.auditLog.create({ data: { userId, ipAddress, action: 'BATH_CONSUMPTION', entity: 'BathConsumption', entityId: consumption.id,
        description: `${amount.toString()} mL de ${p.name} utilizados no atendimento ${id}.` } });
      return consumption;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  async report(from?: string, to?: string) {
    const parse = (s?: string, end = false) => {
      if (!s) return undefined;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new BadRequestException('Data inválida. Use AAAA-MM-DD.');
      const d = new Date(`${s}T${end ? '23:59:59.999' : '00:00:00.000'}Z`);
      if (Number.isNaN(d.valueOf()) || d.toISOString().slice(0,10) !== s) throw new BadRequestException('Data inválida.');
      return d;
    };
    const gte = parse(from), lte = parse(to, true);
    if (gte && lte && gte > lte) throw new BadRequestException('Período inválido.');
    const filter = { createdAt: { gte, lte } };
    const [visits, records] = await Promise.all([
      this.db.bathVisit.count({ where: { status: { not: 'CANCELLED' }, ...filter } }),
      this.db.bathConsumption.findMany({ where: filter, include: { product: { select: { id: true, name: true } } }, take: 10000, orderBy: { createdAt: 'desc' } }),
    ]);
    const totals = new Map<string, { productId: string; name: string; quantityMl: number; cost: number }>();
    for (const c of records) {
      const old = totals.get(c.productId) ?? { productId: c.productId, name: c.product.name, quantityMl: 0, cost: 0 };
      old.quantityMl += Number(c.quantityMl);
      old.cost += Number(c.stockQuantity.mul(c.unitCost));
      totals.set(c.productId, old);
    }
    return { visits, consumptions: records.length, truncated: records.length === 10000,
      products: Array.from(totals.values()).sort((a,b) => b.quantityMl-a.quantityMl) };
  }

  private async retry<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await fn(); }
      catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034' && attempt < 2) continue;
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('Baia ocupada ou operação já registrada. Atualize a tela.');
        throw e;
      }
    }
    throw new ConflictException('Operação concorrente. Tente novamente.');
  }
}
