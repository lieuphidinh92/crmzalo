/**
 * Doanh số nhân sự theo tháng — dùng để tính lương (anh Philip chốt 15/12/2026).
 *
 * - Doanh số thuộc về SALE ĐỨNG TÊN ĐƠN (`assignedSaleId`). Khách mua qua nhiều sale
 *   chỉ được gắn nhãn "khách chung", tiền KHÔNG nhân đôi → Σ nhân viên = công ty.
 *   Vì vậy không dùng `orderScopeWhere` (nó gộp cả đơn do mình tạo hộ người khác).
 * - Tháng theo giờ VN, ngày đặt đơn (thiếu thì lấy ngày tạo), số tiền CÓ VAT.
 * - Đã thu / còn nợ là trạng thái HIỆN TẠI của đơn trong tháng, không phải dòng tiền.
 */
import { debtDaysOverdue, effectiveDebtDueDate, normalizeStatus, toNumber } from '../orders/order-service.js';

export const COUNTABLE_STATUSES = ['confirmed', 'packing', 'shipping', 'completed', 'shipped', 'paid'];
export const UNASSIGNED = 'unassigned';
const NO_BRAND = 'Chưa gắn thương hiệu';
const OTHER_AMOUNT = 'Phí ship / chiết khấu / chênh lệch';

export interface StaffSalesOrder {
  id: string;
  orderCode: string;
  orderDate: Date | null;
  createdAt: Date;
  status: string;
  contactId: string;
  assignedSaleId: string | null;
  totalAmount: number;
  totalAmountValue: unknown;
  paidAmount: unknown;
  debtAmountValue: unknown;
  debtDueDate: Date | null;
  contact: { fullName: string | null; storeName: string | null; phone: string | null; creditTermDays: number | null };
  items: Array<{ lineTotal: number; product: { brand: { name: string } | null } | null }>;
}
/** Đơn tính doanh số + dòng nợ đầu kỳ của các khách có mặt trong tháng, tới hết tháng. */
export interface HistoryOrder {
  contactId: string;
  assignedSaleId: string | null;
  orderDate: Date | null;
  createdAt: Date;
  status: string;
  totalAmount: number;
  totalAmountValue: unknown;
}
interface Input {
  orders: StaffSalesOrder[];
  history: HistoryOrder[];
  names: Map<string, string>;
  start: Date;
  now: Date;
  /** Nhân viên thường chỉ thấy TÊN sale khác trong khách chung, không thấy số tiền. */
  showOtherAmounts: boolean;
}

const orderDay = (o: { orderDate: Date | null; createdAt: Date }) => o.orderDate ?? o.createdAt;
const orderTotal = (o: { totalAmount: number; totalAmountValue: unknown }) =>
  Math.round(toNumber(o.totalAmountValue ?? o.totalAmount));
const vnDate = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
const sumBy = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((sum, row) => sum + pick(row), 0);

export function computeStaffSales({ orders, history, names, start, now, showOtherAmounts }: Input) {
  const saleName = (id: string | null) => (id ? names.get(id) ?? 'Nhân viên' : 'Chưa gán nhân viên');

  // Khách cũ = đã có đơn trước tháng này, hoặc mang nợ đầu kỳ từ sổ cũ.
  const oldCustomers = new Set<string>();
  const salesByCustomer = new Map<string, Map<string, number>>();
  for (const h of history) {
    if (h.status === 'opening_balance') {
      oldCustomers.add(h.contactId);
      continue;
    }
    const inMonth = orderDay(h) >= start;
    if (!inMonth) oldCustomers.add(h.contactId);
    if (!h.assignedSaleId) continue;
    const sales = salesByCustomer.get(h.contactId) ?? new Map<string, number>();
    sales.set(h.assignedSaleId, (sales.get(h.assignedSaleId) ?? 0) + (inMonth ? orderTotal(h) : 0));
    salesByCustomer.set(h.contactId, sales);
  }
  const isShared = (contactId: string) => (salesByCustomer.get(contactId)?.size ?? 0) > 1;

  const prepared = orders.map((o) => {
    const total = orderTotal(o);
    const paid = Math.round(toNumber(o.paidAmount));
    const debt = Math.round(toNumber(o.debtAmountValue));
    const counted = COUNTABLE_STATUSES.includes(o.status);
    const due = effectiveDebtDueDate({ ...o, creditTermDays: o.contact.creditTermDays });
    return {
      raw: o, total, paid, debt, counted,
      overdueDays: counted && debt > 0 ? debtDaysOverdue(due, now) : 0,
      needsCheck: counted && Math.abs(total - paid - debt) > 1,
    };
  });
  type Prepared = (typeof prepared)[number];

  function summarize(rows: Prepared[]) {
    const counted = rows.filter((r) => r.counted);
    const customers = new Set(counted.map((r) => r.raw.contactId));
    const isOld = (r: Prepared) => oldCustomers.has(r.raw.contactId);
    const completed = counted.filter((r) => normalizeStatus(r.raw.status) === 'completed');
    const revenue = sumBy(counted, (r) => r.total);
    const completedRevenue = sumBy(completed, (r) => r.total);
    const ids = [...customers];
    return {
      revenue,
      order_count: counted.length,
      completed_revenue: completedRevenue,
      in_progress_revenue: revenue - completedRevenue,
      customer_count: ids.length,
      old_customers: ids.filter((id) => oldCustomers.has(id)).length,
      new_customers: ids.filter((id) => !oldCustomers.has(id)).length,
      shared_customers: ids.filter(isShared).length,
      old_revenue: sumBy(counted.filter(isOld), (r) => r.total),
      new_revenue: sumBy(counted.filter((r) => !isOld(r)), (r) => r.total),
      shared_revenue: sumBy(counted.filter((r) => isShared(r.raw.contactId)), (r) => r.total),
      paid: sumBy(counted, (r) => r.paid),
      debt: sumBy(counted, (r) => r.debt),
      overdue: sumBy(counted.filter((r) => r.overdueDays > 0), (r) => r.debt),
      needs_check: counted.filter((r) => r.needsCheck).length,
    };
  }

  function brandRows(rows: Prepared[]) {
    const brands = new Map<string, number>();
    for (const r of rows.filter((row) => row.counted)) {
      let lines = 0;
      for (const item of r.raw.items) {
        const amount = Math.round(item.lineTotal ?? 0);
        const name = item.product?.brand?.name ?? NO_BRAND;
        brands.set(name, (brands.get(name) ?? 0) + amount);
        lines += amount;
      }
      // Giữ Σ thương hiệu = doanh số: phần tiền không nằm ở dòng hàng nào để riêng.
      if (r.total !== lines) brands.set(OTHER_AMOUNT, (brands.get(OTHER_AMOUNT) ?? 0) + r.total - lines);
    }
    const revenue = sumBy([...brands.values()], (v) => v);
    return [...brands]
      .filter(([, amount]) => amount !== 0)
      .map(([name, amount]) => ({
        name, revenue: amount, share_pct: revenue > 0 ? Math.round((amount / revenue) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);
  }

  function statusRows(rows: Prepared[]) {
    const statuses = new Map<string, { status: string; counted: boolean; order_count: number; amount: number }>();
    for (const r of rows) {
      const status = normalizeStatus(r.raw.status);
      const row = statuses.get(status) ?? { status, counted: r.counted, order_count: 0, amount: 0 };
      row.order_count += 1;
      row.amount += r.total;
      statuses.set(status, row);
    }
    return [...statuses.values()].sort((a, b) => Number(b.counted) - Number(a.counted) || b.amount - a.amount);
  }

  function customerRows(rows: Prepared[], saleId: string | null) {
    const grouped = new Map<string, Prepared[]>();
    for (const r of rows.filter((row) => row.counted)) {
      grouped.set(r.raw.contactId, [...(grouped.get(r.raw.contactId) ?? []), r]);
    }
    return [...grouped].map(([id, list]) => {
      const contact = list[0].raw.contact;
      const shared = isShared(id);
      return {
        id,
        name: contact.fullName || contact.storeName || 'Khách hàng',
        phone: contact.phone,
        is_new: !oldCustomers.has(id),
        is_shared: shared,
        // Các sale KHÁC từng bán cho khách này, kèm doanh số của họ trong tháng.
        other_sales: shared
          ? [...salesByCustomer.get(id)!].filter(([sid]) => sid !== saleId)
            .map(([sid, revenue]) => ({ name: saleName(sid), revenue: showOtherAmounts ? revenue : null }))
          : [],
        order_count: list.length,
        revenue: sumBy(list, (r) => r.total),
        paid: sumBy(list, (r) => r.paid),
        debt: sumBy(list, (r) => r.debt),
        overdue: sumBy(list.filter((r) => r.overdueDays > 0), (r) => r.debt),
      };
    }).sort((a, b) => b.revenue - a.revenue);
  }

  const bySale = new Map<string | null, Prepared[]>();
  for (const r of prepared) {
    bySale.set(r.raw.assignedSaleId, [...(bySale.get(r.raw.assignedSaleId) ?? []), r]);
  }
  const staff = [...bySale].map(([saleId, rows]) => ({
    sale_id: saleId ?? UNASSIGNED,
    name: saleName(saleId),
    summary: summarize(rows),
    brands: brandRows(rows),
    statuses: statusRows(rows),
    customers: customerRows(rows, saleId),
    orders: rows
      .sort((a, b) => orderDay(b.raw).getTime() - orderDay(a.raw).getTime() || b.raw.orderCode.localeCompare(a.raw.orderCode))
      .map((r) => ({
        id: r.raw.id,
        code: r.raw.orderCode,
        date: vnDate(orderDay(r.raw)),
        customer: r.raw.contact.fullName || r.raw.contact.storeName || 'Khách hàng',
        status: normalizeStatus(r.raw.status),
        counted: r.counted,
        is_new: !oldCustomers.has(r.raw.contactId),
        is_shared: isShared(r.raw.contactId),
        total: r.total,
        paid: r.paid,
        debt: r.debt,
        overdue_days: r.overdueDays,
        needs_check: r.needsCheck,
      })),
  })).sort((a, b) => b.summary.revenue - a.summary.revenue || a.name.localeCompare(b.name, 'vi'));

  return { totals: summarize(prepared), brands: brandRows(prepared), staff };
}
export type StaffSalesReport = ReturnType<typeof computeStaffSales>;
