import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const D = Prisma.Decimal;
const speciesOptions = ['DOG', 'CAT'];
const sizes = ['SMALL', 'MEDIUM', 'LARGE', 'GIANT'];
const liquidUnits = ['L', 'ML'] as const;
function isLiquid(unit: string) { return unit === 'L' || unit === 'ML'; }

function amount(value: unknown, allowZero = false): Prisma.Decimal {
  if (typeof value !== 'string' || !/^\d{1,11}(\.\d{1,3})?$/.test(value)) {
    throw new BadRequestException('Informe mililitros com ate tres casas decimais (use ponto).');
  }
  const n = new D(value);
  if (!n.isFinite() || (allowZero ? n.lt(0) : n.lte(0))) throw new BadRequestException('Quantidade em mL invalida.');
  return n;
}
function asStock(ml: Prisma.Decimal, unit: string): Prisma.Decimal {
  if (!isLiquid(unit)) throw new BadRequestException('Esta operação é exclusiva para insumos em L ou ML. Use Estoque para produtos em UN.');
  const result = unit === 'L' ? ml.div(1000) : ml;
  if (result.decimalPlaces() > 3) throw new BadRequestException('Para estoque em litros, informe mililitros inteiros (resolucao minima de 1 mL).');
  return result;
}
function asMl(stock: Prisma.Decimal, unit: string) {
  if (!isLiquid(unit)) throw new BadRequestException('Conversão de volume exige L ou ML.');
  return unit === 'L' ? stock.mul(1000) : stock;
}
function parseDate(value: string | undefined, end: boolean) {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Data invalida. Use AAAA-MM-DD.');
  const d = new Date(value + (end ? 'T23:59:59.999Z' : 'T00:00:00.000Z'));
  if (isNaN(d.valueOf()) || d.toISOString().slice(0, 10) !== value) throw new BadRequestException('Data invalida.');
  return d;
}

@Injectable()
export class SuppliesService {
  constructor(private readonly db: PrismaService) {}

  async list() {
    const products = await this.db.product.findMany({
      where: { usageType: 'INTERNAL' }, orderBy: { name: 'asc' },
      include: { supplyRules: { orderBy: [{ species: 'asc' }, { size: 'asc' }] } },
    });
    return products.map(p => ({
      id: p.id, name: p.name, active: p.active, unit: p.unit,
      stock: p.currentStock.toFixed(3), stockMl: isLiquid(p.unit) ? asMl(p.currentStock, p.unit).toFixed(3) : null,
      packageVolumeMl: p.packageVolumeMl?.toFixed(3) ?? null,
      costPerUnit: p.costPrice.toFixed(10),
      costPerMl: isLiquid(p.unit) ? p.costPrice.div(p.unit === 'L' ? 1000 : 1).toFixed(10) : null,
      rules: (isLiquid(p.unit) ? p.supplyRules : []).map(r => ({ id: r.id, species: r.species, size: r.size,
        quantityMl: r.quantityMl.toFixed(3), active: r.active })),
    }));
  }

  async rule(data: { productId: string; species: string; size: string; quantityMl: string; active?: boolean }, userId: string, ipAddress?: string) {
    const species = data.species?.toUpperCase();
    const size = data.size?.toUpperCase();
    if (!speciesOptions.includes(species) || !sizes.includes(size)) throw new BadRequestException('Especie ou porte invalido.');
    const ml = amount(data.quantityMl, true);
    const p = await this.db.product.findUnique({ where: { id: data.productId } });
    if (!p || p.usageType !== 'INTERNAL' || !p.controlStock || !p.active) throw new NotFoundException('Insumo interno ativo nao encontrado.');
    asStock(ml, p.unit);
    return this.db.$transaction(async tx => {
      const saved = await tx.supplyConsumptionRule.upsert({
        where: { productId_species_size: { productId: p.id, species, size } },
        create: { productId: p.id, species, size, quantityMl: ml, active: data.active !== false },
        update: { quantityMl: ml, active: data.active !== false },
      });
      await tx.auditLog.create({ data: { userId, ipAddress, action: 'SUPPLY_RULE', entity: 'SupplyConsumptionRule',
        entityId: saved.id, description: `Regra de consumo: ${p.name} (${species}/${size}) ${ml.toString()} mL.` } });
      return saved;
    });
  }

  /** Baixa no mesmo commit da mudanca de status para READY. Manual anterior abate a estimativa. */
  async consumeAutomatically(tx: Prisma.TransactionClient, visit: { id: string; petId: string; bath: boolean; sizeAtService?: string | null }, userId: string, ipAddress?: string) {
    if (!visit.bath) return;
    const pet = await tx.pet.findUnique({ where: { id: visit.petId }, select: { species: true, weightKg: true } });
    if (!pet) return;
    const speciesRaw = pet.species.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const species = ['gato','gata','felino','felina','cat'].includes(speciesRaw) ? 'CAT' : 'DOG';
    const size = visit.sizeAtService ?? (!pet.weightKg ? null : pet.weightKg.lte(10) ? 'SMALL' : pet.weightKg.lte(25) ? 'MEDIUM' : pet.weightKg.lte(40) ? 'LARGE' : 'GIANT');
    // Sem peso registrado, nao adivinhar porte: operador pode usar registro manual.
    if (!size) return;
    const rules = await tx.supplyConsumptionRule.findMany({
      where: { species, size, active: true, product: { active: true, usageType: 'INTERNAL', controlStock: true, unit: { in: [...liquidUnits] } } },
      include: { product: true },
    });
    for (const rule of rules) {
      const previous = await tx.bathConsumption.aggregate({
        where: { visitId: visit.id, productId: rule.productId }, _sum: { quantityMl: true },
      });
      const alreadyUsed = previous._sum.quantityMl ?? new D(0);
      const remaining = rule.quantityMl.minus(alreadyUsed);
      if (remaining.lte(0)) continue;
      const decrement = asStock(remaining, rule.product.unit);
      const product = await tx.product.findUniqueOrThrow({ where: { id: rule.productId } });
      if (product.currentStock.lt(decrement)) {
        throw new ConflictException(`Estoque insuficiente de ${product.name} para registrar consumo automatico. Reponha o estoque ou ajuste a regra.`);
      }
      const hash = createHash('sha256').update(`AUTO|${visit.id}|${rule.productId}`).digest('hex');
      const requestKey = `${hash.slice(0,8)}-${hash.slice(8,12)}-4${hash.slice(13,16)}-a${hash.slice(17,20)}-${hash.slice(20,32)}`;
      const old = await tx.bathConsumption.findUnique({ where: { requestKey } });
      if (old) continue;
      const updated = await tx.product.updateMany({
        where: { id: product.id, currentStock: product.currentStock, active: true },
        data: { currentStock: { decrement } },
      });
      if (updated.count !== 1) throw new ConflictException('Estoque alterado durante a baixa automatica.');
      const c = await tx.bathConsumption.create({ data: { requestKey, visitId: visit.id, productId: product.id, userId,
        quantityMl: remaining, stockQuantity: decrement, unitCost: product.costPrice, source: 'AUTO' } });
      await tx.stockMovement.create({ data: { productId: product.id, userId, type: 'EXIT', quantity: decrement.neg(),
        previousStock: product.currentStock, newStock: product.currentStock.minus(decrement), unitCost: product.costPrice,
        operationId: c.id, reason: 'Consumo automatico banho e tosa', observations: `Atendimento ${visit.id}; ${remaining.toString()} mL` } });
      await tx.auditLog.create({ data: { userId, ipAddress, action: 'SUPPLY_AUTO_CONSUME', entity: 'BathConsumption',
        entityId: c.id, description: `Baixa automatica de ${remaining.toString()} mL de ${product.name}, atendimento ${visit.id}.` } });
    }
  }

  /** Concilia somente a DIFERENCA; nunca baixa o galao inteiro uma segunda vez. */
  async count(data: { productId: string; countedMl: string; reason: string }, userId: string, ipAddress?: string) {
    const counted = amount(data.countedMl, true);
    const reason = data.reason?.trim();
    if (!reason || reason.length < 5 || reason.length > 200) throw new BadRequestException('Informe o motivo da conferencia (5 a 200 caracteres).');
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.db.$transaction(async tx => {
          const p = await tx.product.findUnique({ where: { id: data.productId } });
          if (!p || p.usageType !== 'INTERNAL' || !p.controlStock) throw new NotFoundException('Insumo interno nao encontrado.');
          const physical = asStock(counted, p.unit);
          const expected = asMl(p.currentStock, p.unit);
          const differenceStock = physical.minus(p.currentStock);
          const change = await tx.product.updateMany({ where: { id: p.id, currentStock: p.currentStock },
            data: { currentStock: physical } });
          if (change.count !== 1) throw new ConflictException('Saldo alterado durante conferencia.');
          const result = await tx.supplyCount.create({ data: { productId: p.id, userId, expectedMl: expected, countedMl: counted,
            differenceMl: counted.minus(expected), unitCost: p.costPrice, reason } });
          if (!differenceStock.isZero()) {
            await tx.stockMovement.create({ data: { productId: p.id, userId, type: 'ADJUSTMENT',
              quantity: differenceStock, previousStock: p.currentStock, newStock: physical,
              unitCost: p.costPrice, operationId: result.id, reason: 'Conferencia fisica de insumos', observations: reason } });
          }
          await tx.auditLog.create({ data: { userId, ipAddress, action: 'SUPPLY_PHYSICAL_COUNT', entity: 'SupplyCount',
            entityId: result.id, description: `${p.name}: esperado ${expected.toString()} mL, contado ${counted.toString()} mL. ${reason}` } });
          return { id: result.id, expectedMl: expected.toFixed(3), countedMl: counted.toFixed(3),
            differenceMl: counted.minus(expected).toFixed(3), unit: p.unit };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034' && attempt < 2) continue;
        throw e;
      }
    }
    throw new ConflictException('Falha por concorrencia no inventario.');
  }

  async report(start?: string, end?: string) {
    const gte = parseDate(start, false), lte = parseDate(end, true);
    if (gte && lte && gte > lte) throw new BadRequestException('Periodo invalido.');
    const where = { createdAt: { gte, lte } };
    const [products, consumption, counts, incoming, manualMovements, visits] = await Promise.all([
      this.db.product.findMany({ where: { usageType: 'INTERNAL', unit: { in: ['UN', ...liquidUnits] } }, select: {
        id: true, name: true, unit: true, costPrice: true, currentStock: true } }),
      this.db.bathConsumption.findMany({ where: { ...where, product: { usageType: 'INTERNAL', unit: { in: [...liquidUnits] } } }, select: {
        productId: true, quantityMl: true, unitCost: true, stockQuantity: true, source: true } }),
      this.db.supplyCount.findMany({ where: { ...where, product: { unit: { in: [...liquidUnits] } } }, select: { id: true, productId: true, differenceMl: true, unitCost: true } }),
      this.db.purchaseReceiptItem.findMany({ where: { ...where, product: { usageType: 'INTERNAL', unit: { in: ['UN', ...liquidUnits] } } },
        select: { productId: true, quantity: true, unitCost: true, purchaseItem: { select: { packageVolumeMl: true, packageUnitCost: true } } } }),
      this.db.stockMovement.findMany({ where: { ...where, type: { in: ['ENTRY', 'ADJUSTMENT', 'EXIT'] },
        product: { usageType: 'INTERNAL', unit: { in: ['UN', ...liquidUnits] } } }, select: { productId: true, type: true, quantity: true, unitCost: true, operationId: true } }),
      this.db.bathVisit.count({ where: { ...where, bath: true, status: { not: 'CANCELLED' } } }),
    ]);
    const countIds = new Set(counts.map(c=>c.id));
    const unitProducts = products.filter(p=>p.unit==='UN').map(p=>{
      const receipts = incoming.filter(c=>c.productId===p.id);
      const withdrawals = manualMovements.filter(c=>c.productId===p.id && c.type==='EXIT');
      return { productId:p.id, purchasedCost:receipts.reduce((a,c)=>a.plus(c.quantity.mul(c.unitCost)),new D(0)).toFixed(2),
        usedCost:withdrawals.reduce((a,c)=>a.minus(c.quantity.mul(c.unitCost??new D(0))),new D(0)).toFixed(2) };
    });
    return { baths: visits, unitProducts, products: products.filter(p=>isLiquid(p.unit)).map(p => {
      const used = consumption.filter(c => c.productId === p.id);
      const adjustments = counts.filter(c => c.productId === p.id);
      const purchases = incoming.filter(c => c.productId === p.id);
      const estimatedMl = used.reduce((a,c) => a.plus(c.quantityMl), new D(0));
      const stockAdjustments = manualMovements.filter(c => c.productId === p.id && c.type === 'ADJUSTMENT' && !countIds.has(c.operationId??''));
      const physicalDifferenceMl = adjustments.reduce((a,c) => a.plus(c.differenceMl), new D(0))
        .plus(stockAdjustments.reduce((a,c) => a.plus(asMl(c.quantity, p.unit)), new D(0)));
      const usedCost = used.reduce((a,c) => a.plus(c.stockQuantity.mul(c.unitCost)), new D(0));
      const adjustedCost = adjustments.reduce((a,c) => a.minus(c.differenceMl.mul(c.unitCost).div(p.unit === 'L' ? 1000 : 1)), new D(0));
      const acquiredCost = purchases.reduce((a,c) => {
        const v = c.purchaseItem.packageVolumeMl, cost = c.purchaseItem.packageUnitCost;
        return a.plus(v?.gt(0) && cost != null ? asMl(c.quantity,p.unit).div(v).mul(cost) : c.quantity.mul(c.unitCost));
      }, new D(0));
      const manualEntryCost = manualMovements.filter(c => c.productId === p.id && c.type === 'ENTRY').reduce((a,c) => a.plus(c.quantity.mul(c.unitCost ?? new D(0))), new D(0));
      const otherAdjustmentCost = stockAdjustments.reduce((a,c) => a.minus(c.quantity.mul(c.unitCost ?? new D(0))), new D(0));
      return { productId: p.id, name: p.name,
        estimatedMl: estimatedMl.toFixed(3), physicalDifferenceMl: physicalDifferenceMl.toFixed(3),
        netUsedMl: estimatedMl.minus(physicalDifferenceMl).toFixed(3),
        consumedCost: usedCost.toFixed(2),
        adjustmentCost: adjustedCost.plus(otherAdjustmentCost).toFixed(2),
        manualEntryCost: manualEntryCost.toFixed(2),
        purchasedCost: acquiredCost.toFixed(2),
        currentMl: asMl(p.currentStock, p.unit).toFixed(3),
        automaticCount: used.filter(c => c.source === 'AUTO').length,
        manualCount: used.filter(c => c.source === 'MANUAL').length,
        countChecks: adjustments.length,
      };
    }) };
  }
}
