/**
 * GET /api/v1/sale-app/reports/staff-sales?month=YYYY-MM            → tổng hợp từng nhân viên
 * GET /api/v1/sale-app/reports/staff-sales?month=YYYY-MM&format=xlsx → file Excel tính lương
 * GET /api/v1/sale-app/reports/staff-sales/:saleId?month=YYYY-MM     → chi tiết 1 nhân viên
 *
 * Owner/admin xem tất cả. Mọi member CHỈ xem của mình — cố ý KHÔNG nới theo cờ
 * `canViewAllOrders`: cờ đó để giao hàng/đối soát, không phải để xem số tính lương.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { prisma } from '../../shared/database/prisma-client.js';
import { logger } from '../../shared/utils/logger.js';
import { authMiddleware } from '../auth/auth-middleware.js';
import { reqUser } from '../orders/order-service.js';
import { dashboardMonthRange } from '../sale-app/dashboard-month.js';
import { COUNTABLE_STATUSES, UNASSIGNED, computeStaffSales } from './staff-sales-service.js';

type User = ReturnType<typeof reqUser>;
type MonthRange = ReturnType<typeof dashboardMonthRange>;
const isManager = (user: User) => user.role === 'owner' || user.role === 'admin';

async function loadReport(user: User, { start, end }: MonthRange) {
  const manager = isManager(user);
  const dateRange = { gte: start, lt: end };
  const data = await prisma.$transaction(async (tx) => {
    const orders = await tx.order.findMany({
      where: {
        orgId: user.orgId,
        status: { not: 'opening_balance' },
        OR: [{ orderDate: dateRange }, { orderDate: null, createdAt: dateRange }],
        ...(manager ? {} : { assignedSaleId: user.id }),
      },
      select: {
        id: true, orderCode: true, orderDate: true, createdAt: true, status: true,
        contactId: true, assignedSaleId: true, totalAmount: true, totalAmountValue: true,
        paidAmount: true, debtAmountValue: true, debtDueDate: true,
        contact: { select: { fullName: true, storeName: true, phone: true, creditTermDays: true } },
        items: { select: { lineTotal: true, product: { select: { brand: { select: { name: true } } } } } },
      },
    });
    // Khách cũ/mới và khách chung phải xét đơn của CẢ công ty, kể cả khi member xem.
    const history = await tx.order.findMany({
      where: {
        orgId: user.orgId,
        contactId: { in: [...new Set(orders.map((o) => o.contactId))] },
        OR: [
          { status: 'opening_balance' },
          {
            status: { in: COUNTABLE_STATUSES },
            OR: [{ orderDate: { lt: end } }, { orderDate: null, createdAt: { lt: end } }],
          },
        ],
      },
      select: {
        contactId: true, assignedSaleId: true, orderDate: true, createdAt: true,
        status: true, totalAmount: true, totalAmountValue: true,
      },
    });
    const users = await tx.user.findMany({ where: { orgId: user.orgId }, select: { id: true, fullName: true } });
    return { orders, history, users };
  }, { isolationLevel: 'RepeatableRead' });

  return computeStaffSales({
    orders: data.orders,
    history: data.history,
    names: new Map(data.users.map((u) => [u.id, u.fullName])),
    start,
    now: new Date(),
    showOtherAmounts: manager,
  });
}

export async function staffSalesRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authMiddleware);

  function parseMonth(request: FastifyRequest, reply: FastifyReply): MonthRange | null {
    reply.header('Cache-Control', 'no-store');
    try {
      return dashboardMonthRange((request.query as { month?: string }).month);
    } catch (err) {
      reply.status(400).send({ error: (err as Error).message });
      return null;
    }
  }

  app.get('/api/v1/sale-app/reports/staff-sales', async (request, reply) => {
    const range = parseMonth(request, reply);
    if (!range) return reply;
    try {
      const user = reqUser(request);
      const report = await loadReport(user, range);
      if ((request.query as { format?: string }).format === 'xlsx') {
        const { buildStaffSalesExport } = await import('./staff-sales-export.js');
        const buffer = await buildStaffSalesExport(report, range.month);
        return reply
          .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
          .header('Content-Disposition', `attachment; filename="Doanh-so-nhan-su-${range.month}.xlsx"`)
          .send(buffer);
      }
      return {
        month: range.month,
        can_view_all: isManager(user),
        totals: report.totals,
        brands: report.brands,
        staff: report.staff.map(({ sale_id, name, summary }) => ({ sale_id, name, ...summary })),
      };
    } catch (err) {
      logger.error('[staff-sales] overview error:', err);
      return reply.status(500).send({ error: 'Lỗi tải doanh số nhân sự' });
    }
  });

  app.get('/api/v1/sale-app/reports/staff-sales/:saleId', async (request, reply) => {
    const range = parseMonth(request, reply);
    if (!range) return reply;
    const user = reqUser(request);
    const { saleId } = request.params as { saleId: string };
    if (!isManager(user) && saleId !== user.id) {
      return reply.status(403).send({ error: 'Bạn chỉ xem được doanh số của mình' });
    }
    try {
      const report = await loadReport(user, range);
      const detail = report.staff.find((s) => s.sale_id === saleId);
      if (detail) return { month: range.month, ...detail };
      // Không có đơn trong tháng vẫn là câu trả lời hợp lệ, không phải lỗi.
      const person = saleId === UNASSIGNED
        ? { fullName: 'Chưa gán nhân viên' }
        : await prisma.user.findFirst({ where: { id: saleId, orgId: user.orgId }, select: { fullName: true } });
      if (!person) return reply.status(404).send({ error: 'Không tìm thấy nhân viên' });
      const empty = computeStaffSales({
        orders: [], history: [], names: new Map(), start: range.start, now: new Date(), showOtherAmounts: false,
      });
      return {
        month: range.month, sale_id: saleId, name: person.fullName,
        summary: empty.totals, brands: [], statuses: [], customers: [], orders: [],
      };
    } catch (err) {
      logger.error('[staff-sales] detail error:', err);
      return reply.status(500).send({ error: 'Lỗi tải chi tiết doanh số nhân viên' });
    }
  });
}
