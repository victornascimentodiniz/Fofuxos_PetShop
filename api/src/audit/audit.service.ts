import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditFilters {
  page?: string;
  limit?: string;
  from?: string;
  to?: string;
  action?: string;
  entity?: string;
  userId?: string;
  search?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly db: PrismaService) {}

  private integer(value: string | undefined, fallback: number, max: number) {
    if (value === undefined || value === '') return fallback;
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 1 || number > max) {
      throw new BadRequestException('Parâmetro numérico inválido.');
    }
    return number;
  }

  private where(filters: AuditFilters): Prisma.AuditLogWhereInput {
    const where: Prisma.AuditLogWhereInput = {};
    for (const key of ['action', 'entity', 'userId'] as const) {
      const value = filters[key]?.trim();
      if (value) {
        if (value.length > 100) throw new BadRequestException('Filtro muito longo.');
        if (key === 'action') where.action = value;
        if (key === 'entity') where.entity = value;
        if (key === 'userId') {
          if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(value)) throw new BadRequestException('Usuário inválido.');
          where.userId = value;
        }
      }
    }
    const search = filters.search?.trim().slice(0, 120);
    if (search) where.OR = [
      { description: { contains: search, mode: 'insensitive' } },
      { action: { contains: search, mode: 'insensitive' } },
      { entity: { contains: search, mode: 'insensitive' } },
      { user: { is: { name: { contains: search, mode: 'insensitive' } } } },
    ];
    const from = filters.from?.trim();
    const to = filters.to?.trim();
    const parseDate = (v: string, end = false) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new BadRequestException('Use datas no formato AAAA-MM-DD.');
      const date = new Date(`${v}T${end ? '23:59:59.999' : '00:00:00.000'}Z`);
      if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== v) throw new BadRequestException('Data inválida.');
      return date;
    };
    if (from || to) {
      const gte = from ? parseDate(from) : undefined;
      const lte = to ? parseDate(to, true) : undefined;
      if (gte && lte && gte > lte) throw new BadRequestException('Período inválido.');
      where.createdAt = { gte, lte };
    }
    return where;
  }

  async list(filters: AuditFilters) {
    const page = this.integer(filters.page, 1, 100000);
    const limit = this.integer(filters.limit, 25, 100);
    const where = this.where(filters);
    const [data, total] = await this.db.$transaction([
      this.db.auditLog.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit, take: limit,
        select: { id: true, action: true, description: true, entity: true, entityId: true,
          ipAddress: true, createdAt: true, userId: true,
          user: { select: { id: true, name: true, username: true } } },
      }),
      this.db.auditLog.count({ where }),
    ]);
    return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async options() {
    const [actions, entities, users] = await Promise.all([
      this.db.auditLog.groupBy({ by: ['action'], _count: { _all: true }, orderBy: { action: 'asc' } }),
      this.db.auditLog.groupBy({ by: ['entity'], _count: { _all: true }, orderBy: { entity: 'asc' } }),
      this.db.user.findMany({ select: { id: true, name: true, username: true }, orderBy: { name: 'asc' } }),
    ]);
    return { actions: actions.map(x => ({ value: x.action, count: x._count._all })),
      entities: entities.filter(x => x.entity).map(x => ({ value: x.entity as string, count: x._count._all })), users };
  }

  async summary(filters: AuditFilters) {
    const where = this.where(filters);
    const [total, actions, recent] = await Promise.all([
      this.db.auditLog.count({ where }),
      this.db.auditLog.groupBy({ by: ['action'], where, _count: { _all: true }, orderBy: { _count: { action: 'desc' } }, take: 12 }),
      this.db.auditLog.findFirst({ where, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    ]);
    return { total, mostCommon: actions.map(a => ({ action: a.action, count: a._count._all })),
      lastActivityAt: recent?.createdAt ?? null };
  }

  async csv(filters: AuditFilters) {
    const where = this.where(filters);
    const limit = 10000;
    const rows = await this.db.auditLog.findMany({
      where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1,
      select: { id: true, createdAt: true, action: true, description: true, entity: true,
        entityId: true, ipAddress: true, user: { select: { name: true, username: true } } },
    });
    if (rows.length > limit) throw new BadRequestException('Há mais de 10.000 eventos. Reduza o período para exportar.');
    const cell = (v: unknown) => {
      let s = String(v ?? '');
      // Evita execução de fórmulas em Excel e outros leitores de planilhas.
      if (/^[\s]*[=+\-@]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const header = ['Data (UTC)', 'Ação', 'Módulo/Entidade', 'Descrição', 'Usuário', 'Login', 'ID do registro', 'IP', 'ID auditoria'];
    const records = rows.map(x => [x.createdAt.toISOString(), x.action, x.entity, x.description,
      x.user?.name ?? 'Sistema / não identificado', x.user?.username, x.entityId, x.ipAddress, x.id]);
    return '\uFEFF' + [header, ...records].map(line => line.map(cell).join(';')).join('\r\n');
  }
}
