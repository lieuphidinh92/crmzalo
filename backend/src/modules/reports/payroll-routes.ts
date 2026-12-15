/**
 * GET /api/v1/sale-app/payroll/me?month=YYYY-MM  → lương tạm tính của CHÍNH MÌNH
 * GET /api/v1/sale-app/payroll?month=YYYY-MM     → cả đội (owner/admin)
 * PUT /api/v1/sale-app/payroll/attendance        → nhập giờ làm / ngày nghỉ của tháng (owner/admin)
 */
import type { FastifyInstance, FastifyReply } from 'fastify';
import { prisma } from '../../shared/database/prisma-client.js';
import { logger } from '../../shared/utils/logger.js';
import { authMiddleware } from '../auth/auth-middleware.js';
import { requireRole } from '../auth/role-middleware.js';
import { reqUser } from '../orders/order-service.js';
import { dashboardMonthRange } from '../sale-app/dashboard-month.js';
import { computePayroll, planForMonth, workingDays, type Attendance, type PayrollPlan } from './payroll-service.js';
import { COUNTABLE_STATUSES } from './staff-sales-service.js';

const PLANS_KEY = 'payroll_plans';
// Mỗi người/tháng/loại một dòng riêng → hai người cùng nhập không ghi đè nhau.
const attendanceKey = (field: keyof Attendance, month: string, userId: string) => `payroll_${field}:${month}:${userId}`;
type Range = ReturnType<typeof dashboardMonthRange>;

async function loadPayroll(orgId: string, range: Range, onlyUserId?: string) {
  const setting = await prisma.appSetting.findUnique({
    where: { orgId_settingKey: { orgId, settingKey: PLANS_KEY } }, select: { valuePlain: true },
  });
  const plans = JSON.parse(setting?.valuePlain || '{}') as Record<string, PayrollPlan[]>;
  const planned = Object.keys(plans).filter((id) => (!onlyUserId || id === onlyUserId) && planForMonth(plans[id], range.month));
  if (!planned.length) return [];

  const users = await prisma.user.findMany({
    // Không tính lương cho tháng trước khi có tài khoản.
    where: { orgId, id: { in: planned }, createdAt: { lt: range.end } },
    select: { id: true, fullName: true }, orderBy: { fullName: 'asc' },
  });
  const userIds = users.map((u) => u.id);
  const dateRange = { gte: range.start, lt: range.end };
  const orders = await prisma.order.findMany({
    where: {
      orgId, assignedSaleId: { in: userIds }, status: { in: COUNTABLE_STATUSES },
      OR: [{ orderDate: dateRange }, { orderDate: null, createdAt: dateRange }],
    },
    select: {
      status: true, assignedSaleId: true,
      totalAmount: true, totalAmountValue: true, discountAmount: true,
      items: { select: { lineTotal: true, lineCost: true, product: { select: { brand: { select: { name: true } } } } } },
    },
  });
  const attendanceRows = await prisma.appSetting.findMany({
    where: { orgId, settingKey: { in: userIds.flatMap((id) => [attendanceKey('hours', range.month, id), attendanceKey('days_off', range.month, id)]) } },
    select: { settingKey: true, valuePlain: true },
  });
  const entered = new Map(attendanceRows.map((r) => [r.settingKey, Number(r.valuePlain)]));
  const calendar = workingDays(range.month);

  return users.map((u) => ({
    user_id: u.id,
    name: u.fullName,
    ...computePayroll(
      planForMonth(plans[u.id], range.month)!, orders.filter((o) => o.assignedSaleId === u.id),
      {
        hours: entered.get(attendanceKey('hours', range.month, u.id)) ?? null,
        days_off: entered.get(attendanceKey('days_off', range.month, u.id)) ?? null,
      },
      calendar,
    ),
  }));
}

export async function payrollRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authMiddleware);

  function parseMonth(month: string | undefined, reply: FastifyReply): Range | null {
    reply.header('Cache-Control', 'no-store');
    try {
      return dashboardMonthRange(month);
    } catch (err) {
      reply.status(400).send({ error: (err as Error).message });
      return null;
    }
  }

  app.get<{ Querystring: { month?: string } }>('/api/v1/sale-app/payroll/me', async (request, reply) => {
    const range = parseMonth(request.query.month, reply);
    if (!range) return reply;
    try {
      const user = reqUser(request);
      const [payroll] = await loadPayroll(user.orgId, range, user.id);
      return { month: range.month, payroll: payroll ?? null, updated_at: new Date().toISOString() };
    } catch (err) {
      logger.error('[payroll] me error:', err);
      return reply.status(500).send({ error: 'Lỗi tải lương tạm tính' });
    }
  });

  app.get<{ Querystring: { month?: string } }>(
    '/api/v1/sale-app/payroll', { preHandler: requireRole('owner', 'admin') },
    async (request, reply) => {
      const range = parseMonth(request.query.month, reply);
      if (!range) return reply;
      try {
        return { month: range.month, staff: await loadPayroll(reqUser(request).orgId, range) };
      } catch (err) {
        logger.error('[payroll] team error:', err);
        return reply.status(500).send({ error: 'Lỗi tải bảng lương tạm tính' });
      }
    },
  );

  app.put<{ Body: { month?: string; user_id?: string; field?: string; value?: number | null } }>(
    '/api/v1/sale-app/payroll/attendance', { preHandler: requireRole('owner', 'admin') },
    async (request, reply) => {
      const { month, user_id: userId, field, value } = request.body ?? {};
      if (!month || !userId) return reply.status(400).send({ error: 'Thiếu tháng hoặc nhân viên' });
      const range = parseMonth(month, reply);
      if (!range) return reply;
      if (field !== 'hours' && field !== 'days_off') return reply.status(400).send({ error: 'Loại chấm công không hợp lệ' });
      const max = field === 'hours' ? 744 : workingDays(range.month).standard;
      if (value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max)) {
        return reply.status(400).send({ error: `${field === 'hours' ? 'Số giờ làm' : 'Số ngày nghỉ'} phải từ 0 đến ${max}` });
      }
      try {
        const { orgId } = reqUser(request);
        const person = await prisma.user.findFirst({ where: { id: userId, orgId }, select: { id: true } });
        if (!person) return reply.status(404).send({ error: 'Không tìm thấy nhân viên' });
        const settingKey = attendanceKey(field, range.month, userId);
        const valuePlain = String(value);
        if (value === null) await prisma.appSetting.deleteMany({ where: { orgId, settingKey } });
        else {
          await prisma.appSetting.upsert({
            where: { orgId_settingKey: { orgId, settingKey } },
            create: { orgId, settingKey, valuePlain }, update: { valuePlain },
          });
        }
        const [payroll] = await loadPayroll(orgId, range, userId);
        return { payroll: payroll ?? null };
      } catch (err) {
        logger.error('[payroll] attendance error:', err);
        return reply.status(500).send({ error: 'Không lưu được chấm công' });
      }
    },
  );
}
