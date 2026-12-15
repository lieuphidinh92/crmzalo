import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';

// Dữ liệu giả, không chạm DB. An & Bình cùng bán cho khách "chung" trong tháng 11.
const day = (d: string) => new Date(`${d}T10:00:00+07:00`);
const order = (code: string, sale: string | null, contactId: string, date: string, total: number, extra: any = {}) => ({
  id: code, orderCode: code, orderDate: day(date), createdAt: day(date), status: 'completed', contactId,
  assignedSaleId: sale, totalAmount: total, totalAmountValue: total, paidAmount: total, debtAmountValue: 0,
  debtDueDate: null, contact: { fullName: contactId, storeName: null, phone: null, creditTermDays: 0 },
  items: [{ lineTotal: total, product: { brand: { name: 'Manhae' } } }], ...extra,
});
const all = [
  order('CU-1', 'binh', 'chung', '2026-10-05', 999),
  order('A-1', 'an', 'chung', '2026-11-03', 100),
  order('A-2', 'an', 'moi', '2026-11-04', 200, { status: 'shipping', paidAmount: 50, debtAmountValue: 150 }),
  order('A-3', 'an', 'moi', '2026-11-05', 5000, { status: 'cancelled' }),
  order('B-1', 'binh', 'chung', '2026-11-06', 300, { items: [{ lineTotal: 320, product: null }] }),
  order('B-2', 'binh', 'no-cu', '2026-11-07', 40, { paidAmount: 0 }),
  order('X-1', null, 'moi-2', '2026-11-08', 7),
  order('DK', null, 'no-cu', '2026-11-30', 0, { status: 'opening_balance' }),
];
const start = new Date('2026-11-01T00:00:00+07:00');
let sawWhere: any;
const tx = {
  order: {
    findMany: async ({ where }: any) => {
      if (where.contactId) return all.filter((o) => where.contactId.in.includes(o.contactId) && o.status !== 'cancelled');
      sawWhere = where;
      return all.filter((o) => o.orderDate >= start && o.status !== 'opening_balance'
        && (!('assignedSaleId' in where) || o.assignedSaleId === where.assignedSaleId));
    },
  },
  user: { findMany: async () => [{ id: 'an', fullName: 'An' }, { id: 'binh', fullName: 'Bình' }] },
};
(globalThis as any).prisma = {
  $transaction: async (fn: any) => fn(tx),
  user: { findFirst: async ({ where }: any) => (where.id === 'ranh' ? { fullName: 'Rảnh' } : null) },
};
const { staffSalesRoutes } = await import('../src/modules/reports/staff-sales-routes.js');

let user: any;
const app = Fastify();
app.decorateRequest('jwtVerify', async function (this: any) {
  if (!user) throw new Error('no token');
  this.user = { orgId: 'org', ...user };
});
await app.register(staffSalesRoutes);
test.after(() => app.close());
const get = (path = '', query = '?month=2026-11') => app.inject(`/api/v1/sale-app/reports/staff-sales${path}${query}`);

test('quản lý: tiền theo sale đứng tên đơn, tổng nhân viên = tổng công ty', async () => {
  user = { id: 'sep', role: 'owner' };
  const { totals, staff } = (await get()).json();
  assert.equal(totals.revenue, 647);
  assert.equal(staff.reduce((s: number, x: any) => s + x.revenue, 0), 647);
  assert.deepEqual(staff.map((s: any) => [s.name, s.revenue]), [['Bình', 340], ['An', 300], ['Chưa gán nhân viên', 7]]);
  // Khách chung đếm 1 lần ở tổng; nợ đầu kỳ làm khách thành khách cũ dù ngày ghi sổ nằm sau.
  assert.equal(totals.customer_count, 4);
  assert.deepEqual([totals.old_customers, totals.new_customers, totals.shared_customers], [2, 2, 1]);
  assert.equal(totals.old_revenue + totals.new_revenue, totals.revenue);
  assert.equal(totals.needs_check, 1);
});

test('chi tiết: thương hiệu cộng đúng doanh số, đơn huỷ không tính, quá hạn đúng', async () => {
  user = { id: 'sep', role: 'admin' };
  const an = (await get('/an')).json();
  assert.equal(an.summary.completed_revenue, 100);
  assert.equal(an.summary.in_progress_revenue, 200);
  assert.equal(an.summary.overdue, 150);
  assert.equal(an.statuses.find((s: any) => s.status === 'cancelled').counted, false);
  assert.deepEqual(an.customers.find((c: any) => c.id === 'chung').other_sales, [{ name: 'Bình', revenue: 300 }]);
  const binh = (await get('/binh')).json();
  assert.equal(binh.brands.reduce((s: number, b: any) => s + b.revenue, 0), binh.summary.revenue);
});

test('nhân viên chỉ thấy của mình, kể cả khi có cờ xem mọi đơn', async () => {
  user = { id: 'an', role: 'member', canViewAllOrders: true };
  const overview = (await get()).json();
  assert.equal(sawWhere.assignedSaleId, 'an');
  assert.deepEqual(overview.staff.map((s: any) => s.sale_id), ['an']);
  assert.equal(overview.totals.revenue, 300);
  for (const other of ['/binh', '/unassigned']) assert.equal((await get(other)).statusCode, 403);
  const own = (await get('/an')).json();
  assert.equal(own.customers.find((c: any) => c.id === 'chung').is_new, false);
  assert.deepEqual(own.customers.find((c: any) => c.id === 'chung').other_sales, [{ name: 'Bình', revenue: null }]);
});

test('Excel của nhân viên không lọt số người khác', async () => {
  user = { id: 'an', role: 'member' };
  const res = await get('', '?month=2026-11&format=xlsx');
  assert.equal(res.statusCode, 200);
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(res.rawPayload as any);
  const codes = wb.getWorksheet('Chi tiết đơn')!.getColumn(3).values;
  assert.ok(codes.includes('A-1'));
  assert.ok(!codes.includes('B-1'));
  assert.equal(wb.getWorksheet('Tổng hợp')!.getCell('B5').value, 300);
});

test('chưa đăng nhập, tháng sai, người không có đơn', async () => {
  user = null;
  assert.equal((await get()).statusCode, 401);
  user = { id: 'sep', role: 'owner' };
  assert.equal((await get('', '?month=2026-13')).statusCode, 400);
  assert.equal((await get('/ranh')).json().summary.revenue, 0);
  assert.equal((await get('/khong-co')).statusCode, 404);
});
