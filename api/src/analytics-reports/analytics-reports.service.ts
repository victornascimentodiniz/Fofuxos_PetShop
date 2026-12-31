import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { cashShiftFilter, cashShiftLabel } from '../pos/cash-shift';

// Somente leitura: nenhum relatório cria venda, movimenta estoque ou altera caixa.
type ReportKind =
  | 'sales' | 'payments' | 'ticket' | 'cash' | 'operators'
  | 'delivery-discounts' | 'customers-products' | 'categories'
  | 'costs' | 'courtesies' | 'roles' | 'weighted-products'
  | 'bath' | 'deliveries';

type Filters = { start?: string; end?: string; terminal?: string; operatorId?: string; shift?: string };
type Cell = string | number | null;
type ReportRow = Record<string, Cell>;
type Col = { key: string; label: string; format?: 'money' | 'number' | 'date' | 'quantity' | 'percent' };
type Kpi = { label: string; value: number; format?: 'money' | 'number' | 'percent' };

const reports: Record<ReportKind, { title: string; description: string }> = {
  sales: { title: 'Vendas realizadas', description: 'Vendas concluídas no período, por origem e pagamento.' },
  payments: { title: 'Tipo de recebimento', description: 'Distribuição do valor efetivamente recebido por forma de pagamento.' },
  ticket: { title: 'Ticket médio', description: 'Quantidade de vendas, faturamento e valor médio por dia.' },
  cash: { title: 'Caixa por turno', description: 'Aberturas da manhã e da tarde, entregadores, vendas e conferência de caixa.' },
  operators: { title: 'Por operador', description: 'Faturamento e descontos por responsável pela venda.' },
  'delivery-discounts': { title: 'Descontos em entregas', description: 'Descontos das vendas vinculadas a entregas externas.' },
  'customers-products': { title: 'Cliente / produto', description: 'Itens vendidos e identificação do tutor quando vinculados a atendimento pet.' },
  categories: { title: 'Categorias de produtos', description: 'Receita bruta dos itens por categoria e tipo de produto.' },
  costs: { title: 'Custos de vendas (estimativa)', description: 'Estimativa pelo custo atual, não pelo custo histórico da venda.' },
  courtesies: { title: 'Cortesias identificáveis', description: 'Vendas com desconto integral registrado no caixa.' },
  roles: { title: 'Por perfil do operador', description: 'Vendas agrupadas pelo perfil atual do operador.' },
  'weighted-products': { title: 'Produtos por peso', description: 'Itens comercializados por peso no PDV.' },
  bath: { title: 'Banho e tosa', description: 'Atendimentos registrados e valores recebidos associados.' },
  deliveries: { title: 'Entregas e recebimentos', description: 'Pedidos de entrega, situação física e recebimento.' },
};

function round(value: number) { return Math.round((value + Number.EPSILON) * 100) / 100; }
function num(value: { toString(): string } | number | null | undefined): number { return value == null ? 0 : Number(value); }
function iso(value: Date | null | undefined) { return value ? value.toISOString() : ''; }
function percent(n: number, d: number) { return d ? round(n * 100 / d) : 0; }

@Injectable()
export class AnalyticsReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private dateRange(filters: Filters) {
    const now = new Date();
    const from = filters.start ? new Date(filters.start) : new Date(now.getTime() - 30 * 86400000);
    const to = filters.end ? new Date(filters.end) : now;
    if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from >= to || to.getTime() - from.getTime() > 366 * 86400000) {
      throw new BadRequestException('Informe um período válido de até 366 dias.');
    }
    if (filters.operatorId && !/^[a-f\d]{8}-([a-f\d]{4}-){3}[a-f\d]{12}$/i.test(filters.operatorId)) {
      throw new BadRequestException('Identificação do operador inválida.');
    }
    const terminal = filters.terminal?.trim().toUpperCase();
    if (terminal && !/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(terminal)) {
      throw new BadRequestException('Identificação do caixa inválida.');
    }
    return { from, to, terminal };
  }

  private result(kind: ReportKind, rows: ReportRow[], columns: Col[], kpis: Kpi[], notes: string[] = []) {
    return { kind, ...reports[kind], rows, columns, kpis, notes, count: rows.length };
  }

  // Limite explícito para não gerar um relatório incompleto e silenciosamente subcontado.
  private async limited<T>(label: string, query: Promise<T[]>) {
    const rows = await query;
    if (rows.length > 5000) throw new BadRequestException(`${label}: mais de 5.000 registros. Reduza o período para não omitir dados.`);
    return rows;
  }

  async operatorOptions() {
    return this.prisma.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 500 });
  }

  async generate(kindText: string, filters: Filters) {
    if (!Object.prototype.hasOwnProperty.call(reports, kindText)) throw new BadRequestException('Relatório desconhecido.');
    const kind = kindText as ReportKind;
    const { from, to, terminal } = this.dateRange(filters);
    const window = { gte: from, lt: to };
    const saleWhere: Prisma.SaleWhereInput = {
      status: 'COMPLETED', createdAt: window,
      ...(terminal ? { cashSession: { terminalCode: terminal } } : {}),
      ...(filters.operatorId ? { operatorId: filters.operatorId } : {}),
    };

    // Turnos têm a própria janela de abertura. Não misturar datas de venda com datas de abertura.
    if (kind === 'cash') {
      const shift = cashShiftFilter(filters.shift);
      const sessions = await this.limited('Caixas', this.prisma.cashSession.findMany({
        where: { openedAt: window, ...(terminal ? { terminalCode: terminal } : {}),
          ...(filters.operatorId ? { openedById: filters.operatorId } : {}),
          ...(shift !== undefined ? { shift } : {}) },
        orderBy: { openedAt: 'desc' }, take: 5001,
        include: { openedBy: { select: { name: true } }, closedBy: { select: { name: true } },
          sales: { where: { status: 'COMPLETED' }, select: { totalAmount: true } },
          movements: { select: { type: true, amount: true } }, },
      }));
      const rows = sessions.map((s) => {
        const movement = (type: string) => round(s.movements.filter((m) => m.type === type).reduce((a, m) => a + num(m.amount), 0));
        const expected = round(num(s.openingAmount) + movement('SUPPLY') + movement('CASH_SALE') - movement('WITHDRAWAL') - movement('CASH_REFUND'));
        return { terminal: s.terminalCode, shift: cashShiftLabel(s.shift), driver: s.defaultDriverName ?? '—', opening: iso(s.openedAt), closing: iso(s.closedAt),
          operator: s.openedBy.name, status: s.status === 'OPEN' ? 'Aberto' : 'Fechado',
          count: s.sales.length, revenue: round(s.sales.reduce((a, x) => a + num(x.totalAmount), 0)),
          supply: movement('SUPPLY'), withdrawal: movement('WITHDRAWAL'),
          openingAmount: num(s.openingAmount), expected, declared: s.closingDeclaredAmount == null ? null : num(s.closingDeclaredAmount),
          difference: s.closingDeclaredAmount == null ? null : round(num(s.closingDeclaredAmount) - expected),
        };
      });
      return this.result(kind, rows, [
        { key: 'terminal', label: 'Caixa' }, { key: 'shift', label: 'Turno' }, { key: 'driver', label: 'Entregador padrão' }, { key: 'opening', label: 'Abertura', format: 'date' },
        { key: 'closing', label: 'Fechamento', format: 'date' }, { key: 'operator', label: 'Abertura por' },
        { key: 'status', label: 'Situação' }, { key: 'count', label: 'Vendas', format: 'number' },
        { key: 'revenue', label: 'Vendido', format: 'money' }, { key: 'openingAmount', label: 'Fundo', format: 'money' },
        { key: 'supply', label: 'Suprimentos', format: 'money' }, { key: 'withdrawal', label: 'Sangrias', format: 'money' },
        { key: 'expected', label: 'Esperado na gaveta', format: 'money' }, { key: 'declared', label: 'Declarado', format: 'money' },
        { key: 'difference', label: 'Diferença', format: 'money' },
      ], [
        { label: 'Turnos', value: rows.length },
        { label: 'Faturamento dos turnos', value: round(rows.reduce((a, r) => a + r.revenue, 0)), format: 'money' },
        { label: 'Faturamento da manhã', value: round(rows.filter(r => r.shift === 'Manhã').reduce((a, r) => a + r.revenue, 0)), format: 'money' },
        { label: 'Faturamento da tarde', value: round(rows.filter(r => r.shift === 'Tarde').reduce((a, r) => a + r.revenue, 0)), format: 'money' },
        ...(rows.some(r => r.shift === 'Não informado') ? [{ label: 'Faturamento sem turno informado', value: round(rows.filter(r => r.shift === 'Não informado').reduce((a, r) => a + r.revenue, 0)), format: 'money' as const }] : []),
        { label: 'Sangrias', value: round(rows.reduce((a, r) => a + r.withdrawal, 0)), format: 'money' },
        { label: 'Suprimentos', value: round(rows.reduce((a, r) => a + r.supply, 0)), format: 'money' },
      ], ['Filtro de período pela abertura do caixa. O faturamento considera o turno completo, mesmo quando atravessa a meia-noite.', 'O turno é definido na abertura, não calculado pelo horário. Caixas antigos sem classificação aparecem como Não informado.']);
    }

    if (kind === 'bath') {
      const visits = await this.limited('Banho e tosa', this.prisma.bathVisit.findMany({
        where: { createdAt: window, ...(filters.operatorId ? { createdById: filters.operatorId } : {}),
          ...(terminal ? { sale: { cashSession: { terminalCode: terminal } } } : {}) },
        take: 5001, orderBy: { createdAt: 'desc' },
        select: { createdAt: true, status: true, pet: { select: { name: true, species: true, customer: { select: { name: true } } } },
          bay: { select: { number: true } }, lines: { select: { name: true, unitPrice: true } },
          sale: { select: { status: true, totalAmount: true, number: true } }, },
      }));
      const rows = visits.map((v) => ({ date: iso(v.createdAt), pet: v.pet.name,
        tutor: v.pet.customer.name, species: v.pet.species, bay: v.bay?.number ?? '—',
        status: v.status, services: v.lines.map((l) => l.name).join(' + ') || 'Serviço não especificado',
        agreed: round(v.lines.reduce((a, l) => a + num(l.unitPrice), 0)),
        received: v.sale?.status === 'COMPLETED' ? num(v.sale.totalAmount) : 0,
        paid: v.sale?.status === 'COMPLETED' ? 'Venda registrada' : 'Sem venda concluída',
        number: v.sale?.number ?? null,
      }));
      return this.result(kind, rows, [
        { key: 'date', label: 'Entrada', format: 'date' }, { key: 'pet', label: 'Pet' }, { key: 'tutor', label: 'Tutor' },
        { key: 'bay', label: 'Baia' }, { key: 'status', label: 'Situação' }, { key: 'services', label: 'Serviços' },
        { key: 'agreed', label: 'Serviços previstos', format: 'money' }, { key: 'received', label: 'Venda vinculada', format: 'money' },
        { key: 'paid', label: 'Recebimento' },
      ], [ { label: 'Atendimentos', value: rows.length }, { label: 'Atendimentos com venda', value: rows.filter((x) => x.number != null && x.paid === 'Venda registrada').length },
        { label: 'Valor previsto de serviços', value: round(rows.reduce((a, x) => a + x.agreed, 0)), format: 'money' },
      ], ['Venda vinculada pode incluir produtos extras e descontos; não é igual ao preço dos serviços. Relatório filtrado por data de entrada.']);
    }

    if (kind === 'deliveries') {
      const deliveries = await this.limited('Entregas', this.prisma.bathDeliveryOrder.findMany({
        where: { createdAt: window, ...(filters.operatorId ? { createdById: filters.operatorId } : {}),
          ...(terminal ? { sale: { cashSession: { terminalCode: terminal } } } : {}) },
        take: 5001, orderBy: { createdAt: 'desc' },
        select: { createdAt: true, dispatchedAt: true, deliveredAt: true, status: true, driverName: true,
          visit: { select: { pet: { select: { name: true, customer: { select: { name: true } } } } } },
          sale: { select: { number: true, status: true, totalAmount: true, payments: { select: { method: true, amount: true } } } },
        },
      }));
      const rows = deliveries.map((d) => ({ date: iso(d.createdAt), pet: d.visit.pet.name,
        tutor: d.visit.pet.customer.name, driver: d.driverName, status: d.status,
        dispatched: iso(d.dispatchedAt), delivered: iso(d.deliveredAt), sale: d.sale?.number ?? null,
        paid: d.sale?.status === 'COMPLETED' ? 'Registrado' : 'Pendente',
        amount: d.sale?.status === 'COMPLETED' ? num(d.sale.totalAmount) : 0,
        methods: d.sale?.status === 'COMPLETED' ? d.sale.payments.map((x) => x.method).join(' + ') : '—',
      }));
      return this.result(kind, rows, [
        { key: 'date', label: 'Preparação', format: 'date' }, { key: 'pet', label: 'Pet' }, { key: 'tutor', label: 'Tutor' },
        { key: 'driver', label: 'Entregador' }, { key: 'status', label: 'Entrega' },
        { key: 'dispatched', label: 'Saída', format: 'date' }, { key: 'delivered', label: 'Entregue em', format: 'date' },
        { key: 'sale', label: 'Venda', format: 'number' }, { key: 'paid', label: 'Pagamento' },
        { key: 'amount', label: 'Registrado', format: 'money' }, { key: 'methods', label: 'Meios' },
      ], [ { label: 'Pedidos de entrega', value: rows.length },
        { label: 'Ainda sem venda', value: rows.filter((r) => r.paid === 'Pendente').length },
        { label: 'Vendas vinculadas', value: round(rows.reduce((a, r) => a + r.amount, 0)), format: 'money' },
      ], ['Filtro de período pela criação do pedido; pagamento e entrega são processos independentes.']);
    }

    // Relatórios de vendas: usam somente vendas concluídas. Consultas limitadas com erro
    // explícito quando o período exceder 5.000 vendas; jamais truncar silenciosamente.
    const sales = await this.limited('Vendas', this.prisma.sale.findMany({
      where: saleWhere, take: 5001, orderBy: { createdAt: 'desc' },
      select: { id: true, number: true, createdAt: true, subtotal: true, discountAmount: true, totalAmount: true,
        operator: { select: { name: true, role: true, profile: { select: { name: true } } } },
        cashSession: { select: { terminalCode: true } },
        payments: { select: { method: true, amount: true } },
        bathVisit: { select: { pet: { select: { name: true, customer: { select: { name: true } } } } } },
        deliveryOrder: { select: { driverName: true, visit: { select: { pet: { select: { name: true, customer: { select: { name: true } } } } } } } },
        items: { select: { productName: true, productId: true, quantity: true, totalAmount: true,
          product: { select: { name: true, costPrice: true, isService: true, saleType: true, category: { select: { name: true } } } } } },
      },
    }));

    const revenue = round(sales.reduce((a, s) => a + num(s.totalAmount), 0));
    const discounts = round(sales.reduce((a, s) => a + num(s.discountAmount), 0));
    const base = [ { label: 'Vendas', value: sales.length }, { label: 'Faturamento', value: revenue, format: 'money' as const },
      { label: 'Ticket médio', value: sales.length ? round(revenue / sales.length) : 0, format: 'money' as const },
      { label: 'Descontos', value: discounts, format: 'money' as const } ];
    const origin = (s: typeof sales[number]) => s.deliveryOrder ? 'Entrega externa' : s.bathVisit ? 'Retirada de pet' : 'Balcão';
    const customer = (s: typeof sales[number]) => s.bathVisit?.pet.customer.name ?? s.deliveryOrder?.visit.pet.customer.name ?? 'Não identificado';
    const lines = (s: typeof sales[number]) => s.payments.map((p) => `${p.method}: ${num(p.amount).toFixed(2)}`).join(' | ');

    if (kind === 'sales') return this.result(kind, sales.map((s) => ({
      number: s.number, date: iso(s.createdAt), origin: origin(s), operator: s.operator.name,
      terminal: s.cashSession.terminalCode, customer: customer(s),
      items: s.items.map((i) => i.productName).join(', '), gross: num(s.subtotal),
      discount: num(s.discountAmount), net: num(s.totalAmount), payment: lines(s),
    })), [ { key: 'number', label: 'Venda', format: 'number' }, { key: 'date', label: 'Data', format: 'date' },
      { key: 'origin', label: 'Origem' }, { key: 'operator', label: 'Operador' }, { key: 'terminal', label: 'Caixa' },
      { key: 'customer', label: 'Cliente / tutor' }, { key: 'items', label: 'Produtos e serviços' },
      { key: 'gross', label: 'Bruto', format: 'money' }, { key: 'discount', label: 'Desconto', format: 'money' },
      { key: 'net', label: 'Total', format: 'money' }, { key: 'payment', label: 'Pagamentos' }, ], base,
      ['Vendas de balcão sem vínculo de cliente aparecem como “Não identificado”.']);

    if (kind === 'payments') {
      const groups = new Map<string, { amount: number; sales: Set<string> }>();
      sales.forEach((s) => s.payments.forEach((p) => {
        const group = groups.get(p.method) ?? { amount: 0, sales: new Set<string>() };
        group.amount += num(p.amount); group.sales.add(s.id); groups.set(p.method, group);
      }));
      const total = round(Array.from(groups.values()).reduce((a, g) => a + g.amount, 0));
      const rows = Array.from(groups, ([method, g]) => ({ method, count: g.sales.size,
        amount: round(g.amount), share: percent(g.amount, total) })).sort((a, b) => b.amount - a.amount);
      return this.result(kind, rows, [ { key: 'method', label: 'Forma de pagamento' },
        { key: 'count', label: 'Vendas com o meio', format: 'number' },
        { key: 'amount', label: 'Total recebido', format: 'money' }, { key: 'share', label: '% recebido', format: 'percent' }, ],
      [ { label: 'Recebido', value: total, format: 'money' }, { label: 'Meios utilizados', value: rows.length },
        { label: 'Vendas concluídas', value: sales.length } ],
      ['Uma venda com pagamento misto aparece em mais de um meio; a soma das quantidades por meio pode superar a quantidade de vendas.']);
    }

    if (kind === 'ticket') {
      const groups = new Map<string, { count: number; total: number }>();
      // Usa o dia no fuso de São Paulo, não a data UTC.
      const day = (date: Date) => {
        const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
        const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
        return `${part('year')}-${part('month')}-${part('day')}`;
      };
      sales.forEach((s) => { const key = day(s.createdAt); const g = groups.get(key) ?? { count: 0, total: 0 };
        g.count += 1; g.total += num(s.totalAmount); groups.set(key, g); });
      const rows = Array.from(groups, ([date, x]) => ({ date, count: x.count, revenue: round(x.total), average: round(x.total / x.count) })).sort((a, b) => a.date.localeCompare(b.date));
      return this.result(kind, rows, [ { key: 'date', label: 'Dia' }, { key: 'count', label: 'Vendas', format: 'number' },
        { key: 'revenue', label: 'Faturamento', format: 'money' }, { key: 'average', label: 'Ticket médio', format: 'money' }, ], base);
    }

    if (kind === 'operators' || kind === 'roles') {
      const groups = new Map<string, { count: number; revenue: number; discount: number }>();
      sales.forEach((s) => {
        const key = kind === 'operators' ? s.operator.name : (s.operator.profile?.name ?? s.operator.role);
        const g = groups.get(key) ?? { count: 0, revenue: 0, discount: 0 };
        g.count += 1; g.revenue += num(s.totalAmount); g.discount += num(s.discountAmount); groups.set(key, g);
      });
      const rows = Array.from(groups, ([name, x]) => ({ name, count: x.count, revenue: round(x.revenue),
        discounts: round(x.discount), ticket: round(x.revenue / x.count) })).sort((a, b) => b.revenue - a.revenue);
      return this.result(kind, rows, [ { key: 'name', label: kind === 'roles' ? 'Perfil / cargo atual' : 'Operador' },
        { key: 'count', label: 'Vendas', format: 'number' }, { key: 'revenue', label: 'Faturamento', format: 'money' },
        { key: 'discounts', label: 'Descontos', format: 'money' }, { key: 'ticket', label: 'Ticket médio', format: 'money' }, ], base,
        kind === 'roles' ? ['O perfil exibido é o atual do usuário; o sistema não guarda o perfil histórico no instante da venda.'] : []);
    }

    if (kind === 'delivery-discounts') {
      const filtered = sales.filter((s) => s.deliveryOrder && num(s.discountAmount) > 0);
      const rows = filtered.map((s) => ({ number: s.number, date: iso(s.createdAt), customer: customer(s),
        operator: s.operator.name, gross: num(s.subtotal), discount: num(s.discountAmount),
        final: num(s.totalAmount), percent: percent(num(s.discountAmount), num(s.subtotal)) }));
      return this.result(kind, rows, [ { key: 'number', label: 'Venda' }, { key: 'date', label: 'Data', format: 'date' },
        { key: 'customer', label: 'Tutor' }, { key: 'operator', label: 'Operador' },
        { key: 'gross', label: 'Bruto', format: 'money' }, { key: 'discount', label: 'Desconto', format: 'money' },
        { key: 'percent', label: 'Desconto %', format: 'percent' }, { key: 'final', label: 'Total', format: 'money' }, ],
        [ { label: 'Entregas com desconto', value: rows.length }, { label: 'Descontos concedidos', value: round(rows.reduce((a, r) => a + r.discount, 0)), format: 'money' } ]);
    }

    if (kind === 'courtesies') {
      const free = sales.filter((s) => num(s.subtotal) > 0 && num(s.totalAmount) === 0 && num(s.discountAmount) >= num(s.subtotal));
      const rows = free.map((s) => ({ number: s.number, date: iso(s.createdAt), operator: s.operator.name,
        customer: customer(s), original: num(s.subtotal), discount: num(s.discountAmount),
        reason: 'Desconto integral na venda' }));
      return this.result(kind, rows, [ { key: 'number', label: 'Venda' }, { key: 'date', label: 'Data', format: 'date' },
        { key: 'operator', label: 'Operador' }, { key: 'customer', label: 'Cliente' },
        { key: 'original', label: 'Valor original', format: 'money' }, { key: 'discount', label: 'Desconto', format: 'money' },
        { key: 'reason', label: 'Critério' }, ], [ { label: 'Possíveis cortesias', value: rows.length },
          { label: 'Valor integralmente descontado', value: round(rows.reduce((a, r) => a + r.discount, 0)), format: 'money' } ],
          ['Somente vendas com desconto integral. Cortesias não registradas como venda não são rastreáveis neste relatório.']);
    }

    type Item = typeof sales[number]['items'][number];
    const itemRecords: { item: Item; sale: typeof sales[number] }[] = sales.flatMap((s) => s.items.map((item) => ({ item, sale: s })));

    if (kind === 'customers-products') {
      const rows = itemRecords.map(({ item, sale }) => ({ date: iso(sale.createdAt), number: sale.number,
        customer: customer(sale), product: item.productName, quantity: num(item.quantity),
        value: num(item.totalAmount), origin: origin(sale) }));
      return this.result(kind, rows, [ { key: 'date', label: 'Data', format: 'date' },
        { key: 'number', label: 'Venda' }, { key: 'customer', label: 'Cliente / tutor' }, { key: 'product', label: 'Produto / serviço' },
        { key: 'quantity', label: 'Quantidade', format: 'quantity' }, { key: 'value', label: 'Valor do item', format: 'money' },
        { key: 'origin', label: 'Origem' } ], [ { label: 'Itens vendidos', value: rows.length },
          { label: 'Valor bruto dos itens', value: round(rows.reduce((a, x) => a + x.value, 0)), format: 'money' } ],
          ['Os valores por item são antes do desconto aplicado à venda. Vendas de balcão sem cliente não identificam comprador.']);
    }

    if (kind === 'categories') {
      const groups = new Map<string, { quantity: number; amount: number; items: number }>();
      itemRecords.forEach(({ item }) => {
        const key = `${item.product.category.name} / ${item.product.isService ? 'Serviço' : 'Mercadoria'}`;
        const g = groups.get(key) ?? { quantity: 0, amount: 0, items: 0 };
        g.quantity += num(item.quantity); g.amount += num(item.totalAmount); g.items += 1; groups.set(key, g);
      });
      const rows = Array.from(groups, ([name, x]) => ({ name, quantity: round(x.quantity),
        items: x.items, amount: round(x.amount) })).sort((a, b) => b.amount - a.amount);
      return this.result(kind, rows, [ { key: 'name', label: 'Categoria / tipo' },
        { key: 'items', label: 'Linhas vendidas', format: 'number' }, { key: 'quantity', label: 'Quantidade', format: 'quantity' },
        { key: 'amount', label: 'Valor bruto', format: 'money' }, ],
        [ { label: 'Categorias / tipos', value: rows.length }, { label: 'Valor bruto dos itens', value: round(rows.reduce((a, x) => a + x.amount, 0)), format: 'money' } ],
        ['Categorias refletem o cadastro atual do produto. O sistema não possui subgrupo histórico no momento da venda.']);
    }

    if (kind === 'costs') {
      const goods = itemRecords.filter(({ item }) => !item.product.isService);
      const rows = goods.map(({ item, sale }) => {
        const quantity = num(item.quantity); const cost = round(num(item.product.costPrice) * quantity);
        const gross = num(item.totalAmount); return { date: iso(sale.createdAt), number: sale.number,
          product: item.productName, quantity, gross, estimatedCost: cost, grossMargin: round(gross - cost) };
      });
      return this.result(kind, rows, [ { key: 'date', label: 'Data', format: 'date' }, { key: 'number', label: 'Venda' },
        { key: 'product', label: 'Mercadoria' }, { key: 'quantity', label: 'Quantidade', format: 'quantity' },
        { key: 'gross', label: 'Receita bruta', format: 'money' }, { key: 'estimatedCost', label: 'Custo atual estimado', format: 'money' },
        { key: 'grossMargin', label: 'Margem estimada', format: 'money' }, ],
        [ { label: 'Mercadorias vendidas', value: rows.length },
          { label: 'Receita bruta de mercadorias', value: round(rows.reduce((a, x) => a + x.gross, 0)), format: 'money' },
          { label: 'Custo atual estimado', value: round(rows.reduce((a, x) => a + x.estimatedCost, 0)), format: 'money' } ],
          ['IMPORTANTE: custo atual do cadastro, NÃO custo histórico de venda. Não considera descontos globais, mão de obra, taxas ou custo de serviços. Não usar como lucro contábil.']);
    }

    if (kind === 'weighted-products') {
      const weighted = itemRecords.filter(({ item }) => item.product.saleType === 'WEIGHT');
      const groups = new Map<string, { quantity: number; total: number; lines: number }>();
      weighted.forEach(({ item }) => {
        const g = groups.get(item.productId) ?? { quantity: 0, total: 0, lines: 0 };
        g.quantity += num(item.quantity); g.total += num(item.totalAmount); g.lines += 1;
        groups.set(item.productId, g);
      });
      const products = new Map(weighted.map(({ item }) => [item.productId, item.productName]));
      const rows = Array.from(groups, ([id, g]) => ({ product: products.get(id) ?? id,
        quantity: round(g.quantity), sales: g.lines, total: round(g.total),
        average: g.quantity ? round(g.total / g.quantity) : 0 })).sort((a, b) => b.total - a.total);
      return this.result(kind, rows, [ { key: 'product', label: 'Produto vendido por peso' },
        { key: 'sales', label: 'Itens', format: 'number' }, { key: 'quantity', label: 'Quantidade (kg)', format: 'quantity' },
        { key: 'total', label: 'Valor bruto', format: 'money' }, { key: 'average', label: 'Preço médio / kg', format: 'money' }, ],
        [ { label: 'Produtos por peso', value: rows.length },
          { label: 'Quantidade em kg', value: round(rows.reduce((a, x) => a + x.quantity, 0)) },
          { label: 'Valor bruto', value: round(rows.reduce((a, x) => a + x.total, 0)), format: 'money' } ],
          ['Somente produtos cadastrados como venda por peso (WEIGHT). Valores antes dos descontos globais.']);
    }

    // Exaustividade do conjunto ReportKind.
    throw new BadRequestException('Relatório indisponível.');
  }
}
