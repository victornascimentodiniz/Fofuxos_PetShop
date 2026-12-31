import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { IntakeCustomerDto, IntakePetDto } from './bath-intake.dto';

const petSelect = { id:true, name:true, species:true, breed:true, sex:true, weightKg:true, coat:true, allergies:true, careNotes:true } as const;
const customerSelect = {
  id:true, name:true, phone:true,
  pets:{ where:{ active:true }, select:petSelect, orderBy:{ name:'asc' as const } },
} as const;
const clean = (value?: string | null) => value?.trim() || null;

@Injectable()
export class BathIntakeService {
  constructor(private readonly db: PrismaService) {}

  private async requireCash(db: Prisma.TransactionClient, terminalCode: string, userId: string) {
    if (typeof terminalCode !== 'string' || !/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(terminalCode)) throw new BadRequestException('Terminal inválido.');
    const cash = await db.cashSession.findFirst({ where:{terminalCode,status:'OPEN'},select:{openedById:true} });
    if (!cash || cash.openedById !== userId) throw new ConflictException('Abra seu próprio caixa antes de cadastrar ou selecionar um tutor.');
  }

  async search(terminalCode: string, search: string, userId: string, pageValue = '1') {
    if (typeof search !== 'string') throw new BadRequestException('Pesquisa inválida.');
    if (typeof pageValue !== 'string' || !/^[1-9]\d{0,5}$/.test(pageValue)) throw new BadRequestException('Página inválida.');
    const requestedPage = Number(pageValue);
    const pageSize = 15;
    const term = search.trim().slice(0,100);
    const digits = term.replace(/\D/g,'');
    // Uma consulta paginada em vez de baixar todos os clientes ou limitar os
    // resultados às primeiras 30 correspondências. Parâmetros nunca viram SQL.
    const numericFilter = digits.length >= 3 && /^[\d\s().+\-/]+$/.test(term)
      ? Prisma.sql`OR strpos(regexp_replace(coalesce(c.phone,''), '[^0-9]', '', 'g'), ${digits}) > 0
          OR strpos(regexp_replace(coalesce(c.whatsapp,''), '[^0-9]', '', 'g'), ${digits}) > 0
          OR strpos(coalesce(c.document,''), ${digits}) > 0`
      : Prisma.empty;
    const filter = term ? Prisma.sql`
      AND (
        strpos(lower(c.name), lower(${term})) > 0
        OR strpos(coalesce(c.phone,''), ${term}) > 0
        OR strpos(coalesce(c.whatsapp,''), ${term}) > 0
        OR EXISTS (SELECT 1 FROM pets p WHERE p.customer_id=c.id AND p.active=true
                   AND strpos(lower(p.name), lower(${term})) > 0)
        ${numericFilter}
      )
    ` : Prisma.empty;
    return this.db.$transaction(async tx => {
      await this.requireCash(tx,terminalCode,userId);
      const [{total}] = await tx.$queryRaw<{total:number}[]>(Prisma.sql`
        SELECT count(*)::int AS total FROM customers c WHERE c.active=true ${filter}
      `);
      const totalPages = Math.max(1,Math.ceil(total/pageSize));
      const page = Math.min(requestedPage,totalPages);
      const rows = await tx.$queryRaw<{id:string}[]>(Prisma.sql`
        SELECT c.id FROM customers c WHERE c.active=true ${filter}
        ORDER BY c.name ASC,c.id ASC
        LIMIT ${pageSize} OFFSET ${(page-1)*pageSize}
      `);
      const customers = rows.length ? await tx.customer.findMany({
        where:{active:true,id:{in:rows.map(row=>row.id)}},select:customerSelect,
      }) : [];
      const byId = new Map(customers.map(customer=>[customer.id,customer]));
      // Mantém a ordem e inclui apenas pets ativos, como no recebimento anterior.
      const data = rows.flatMap(row=>{const customer=byId.get(row.id);return customer?[customer]:[];});
      return {data,pagination:{page,pageSize,total,totalPages}};
    },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  }

  async createCustomer(data: IntakeCustomerDto, userId: string, ipAddress?: string) {
    const name = clean(data.name);
    if (!name || name.length < 2) throw new BadRequestException('Informe o nome completo do tutor.');
    try {
      return await this.db.$transaction(async tx => {
        await this.requireCash(tx,data.terminalCode,userId);
        const customer = await tx.customer.create({data:{
          name, phone:clean(data.phone), document:clean(data.document), active:true,
        },select:customerSelect});
        await tx.auditLog.create({data:{userId,ipAddress,action:'CUSTOMER_CREATE',entity:'Customer',entityId:customer.id,description:`Cliente cadastrado no PDV: ${customer.name}.`}});
        return customer;
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    } catch (error) { this.handle(error); }
  }

  async createPet(customerId: string, data: IntakePetDto, userId: string, ipAddress?: string) {
    const name = clean(data.name);
    if (!name) throw new BadRequestException('Informe o nome do pet.');
    if (!['DOG','CAT'].includes(data.species)) throw new BadRequestException('Selecione Cão ou Gato.');
    const weight = clean(data.weightKg);
    if (weight && (!/^\d{1,5}(?:\.\d{1,3})?$/.test(weight) || Number(weight)<=0)) throw new BadRequestException('Informe um peso positivo válido ou deixe em branco.');
    try {
      return await this.db.$transaction(async tx => {
        await this.requireCash(tx,data.terminalCode,userId);
        const customer = await tx.customer.findFirst({where:{id:customerId,active:true},select:{id:true}});
        if (!customer) throw new NotFoundException('Tutor não encontrado ou inativo.');
        const pet = await tx.pet.create({data:{
          customerId, name, species:data.species === 'DOG' ? 'Cachorro' : 'Gato', breed:clean(data.breed),
          sex:clean(data.sex), weightKg:weight, coat:clean(data.coat), allergies:clean(data.allergies), careNotes:clean(data.careNotes),active:true,
        },select:petSelect});
        await tx.auditLog.create({data:{userId,ipAddress,action:'PET_CREATE',entity:'Pet',entityId:pet.id,description:`Pet ${pet.name} cadastrado no PDV para cliente ${customerId}.`}});
        return pet;
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    } catch (error) { this.handle(error); }
  }

  private handle(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code==='P2002') throw new ConflictException('Documento já cadastrado. Pesquise o tutor antes de criar outro cadastro.');
      if (error.code==='P2034') throw new ConflictException('Cadastro alterado por outro operador. Pesquise novamente antes de tentar.');
    }
    throw error;
  }
}
