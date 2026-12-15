import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';

// Mức lương giả, dữ liệu giả — không chạm DB.
const commission = {
  type: 'commission', effective_from: '2026-11', hourly_rate: 10, brand: 'Manhae', other_profit_rate: 10,
  tiers: [{ from: 1000, rate: 1 }, { from: 2000, rate: 2 }],
};
const tier = {
  type: 'tier', effective_from: '2026-01',
  tiers: [{ from: 0, label: 'Bậc 1', pay: [{ label: 'P1', amount: 70 }] }, { from: 400, label: 'Bậc 2', pay: [{ label: 'P1', amount: 70 }, { label: 'P3', amount: 30 }] }],
};
const at = (d: string) => new Date(`${d}T10:00:00+07:00`);
const line = (brand: string, lineTotal: number, lineCost: number | null) => ({ lineTotal, lineCost, product: { brand: { name: brand } } });
const order = (id: string, sale: string, contactId: string, date: string, items: any[], extra: any = {}) => ({
  id, assignedSaleId: sale, contactId, orderDate: at(date), createdAt: at(date), status: 'completed', items,
  totalAmount: items.reduce((s, i) => s + i.lineTotal, 0), totalAmountValue: null, discountAmount: 0, ...extra,
});
const db = [
  order('cu', 'khac', 'K1', '2026-10-01', [line('Manhae', 1, 1)]),
  order('a1', 'an', 'K1', '2026-11-02', [line('Manhae', 2000, 1), line('Optibac', 500, 300), line('Optibac', 50, null)]),
  order('a2', 'an', 'MOI', '2026-11-03', [line('Manhae', 5000, 1)]),
  order('a3', 'an', 'MOI', '2026-11-04', [line('Manhae', 100, 1)], { status: 'shipping' }),
  order('b1', 'binh', 'MOI2', '2026-11-05', [line('Optibac', 400, 1)]),
];
const settings = new Map<string, string>([['payroll_plans', JSON.stringify({ an: [commission], binh: [tier] })]]);
const people = [{ id: 'an', fullName: 'An' }, { id: 'binh', fullName: 'Bình' }];
(globalThis as any).prisma = {
  appSetting: {
    findUnique: async ({ where }: any) => ({ valuePlain: settings.get(where.orgId_settingKey.settingKey) }),
    findMany: async ({ where }: any) => where.settingKey.in.filter((k: string) => settings.has(k)).map((k: string) => ({ settingKey: k, valuePlain: settings.get(k) })),
    upsert: async ({ create }: any) => settings.set(create.settingKey, create.valuePlain),
    deleteMany: async ({ where }: any) => settings.delete(where.settingKey),
  },
  user: { findMany: async ({ where }: any) => people.filter((p) => where.id.in.includes(p.id)), findFirst: async ({ where }: any) => people.find((p) => p.id === where.id) ?? null },
  order: {
    findMany: async ({ where }: any) => (where.contactId
      ? db.filter((o) => where.contactId.in.includes(o.contactId))
      : db.filter((o) => where.assignedSaleId.in.includes(o.assignedSaleId) && o.orderDate >= where.OR[0].orderDate.gte && o.orderDate < where.OR[0].orderDate.lt)),
  },
};
const { payrollRoutes } = await import('../src/modules/reports/payroll-routes.js');
let user: any;
const app = Fastify();
app.decorateRequest('jwtVerify', async function (this: any) {
  if (!user) throw new Error('no token');
  this.user = { orgId: 'org', ...user };
});
await app.register(payrollRoutes);
test.after(() => app.close());
const me = async (month = '2026-11') => (await app.inject(`/api/v1/sale-app/payroll/me?month=${month}`)).json().payroll;
const put = (payload: any) => app.inject({ method: 'PUT', url: '/api/v1/sale-app/payroll/hours', payload });

test('hoa hồng: đạt mốc nhân cả doanh số, đơn đầu để riêng, thiếu giờ và giá vốn báo rõ', async () => {
  user = { id: 'an', role: 'member' };
  const p = await me();
  assert.equal(p.revenue, 2100); // 2000 + 100, không gồm đơn đầu 5000
  assert.deepEqual(p.first_orders, { count: 1, amount: 5000 });
  assert.deepEqual(p.lines.map((l: any) => l.amount), [null, 42, 20]); // 2% × 2100; 10% × (500−300)
  assert.equal(p.total, 62);
  assert.equal(p.next_tier, null);
  assert.equal(p.missing_cost_lines, 1);
  assert.equal(p.in_progress_orders, 1);
  assert.ok(!JSON.stringify(p).includes('profit'));
});

test('bậc lương: đúng mốc là lên bậc, tính mọi thương hiệu và cả đơn đầu', async () => {
  user = { id: 'binh', role: 'member' };
  const p = await me();
  assert.equal(p.level, 'Bậc 2');
  assert.equal(p.total, 100);
  const before = await me('2026-12');
  assert.deepEqual([before.level, before.total, before.next_tier.remaining], ['Bậc 1', 70, 400]);
});

test('cơ chế chưa hiệu lực hoặc người không có cơ chế thì không có thẻ', async () => {
  user = { id: 'an', role: 'member' };
  assert.equal(await me('2026-10'), null);
  user = { id: 'sep', role: 'owner' };
  assert.equal(await me(), null);
});

test('nhân viên không xem được cả đội, không tự sửa giờ; quản lý thì được', async () => {
  user = { id: 'an', role: 'member', canViewAllOrders: true };
  assert.equal((await app.inject('/api/v1/sale-app/payroll?month=2026-11')).statusCode, 403);
  assert.equal((await put({ month: '2026-11', user_id: 'an', hours: 9 })).statusCode, 403);
  user = { id: 'sep', role: 'owner' };
  assert.equal((await app.inject('/api/v1/sale-app/payroll?month=2026-11')).json().staff.length, 2);
  assert.equal((await put({ month: '2026-11', user_id: 'an', hours: 10.5 })).json().payroll.total, 167);
  for (const hours of [-1, 745, '8']) assert.equal((await put({ month: '2026-11', user_id: 'an', hours })).statusCode, 400);
  assert.equal((await put({ month: '2026-11', user_id: 'an', hours: null })).json().payroll.hours, null);
  user = null;
  assert.equal((await app.inject('/api/v1/sale-app/payroll/me')).statusCode, 401);
});
