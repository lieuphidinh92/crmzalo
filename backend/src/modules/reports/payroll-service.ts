/**
 * Lương tạm tính theo tháng — cơ chế do anh Philip gửi & chốt 15/12/2026.
 *
 * MỨC LƯƠNG KHÔNG nằm trong code: lưu ở `app_settings` (key `payroll_plans`), mỗi
 * người là danh sách cơ chế theo tháng hiệu lực → đổi mức không làm sai tháng cũ.
 *
 * Hai loại cơ chế:
 *  - commission: lương cứng hoặc lương giờ + % TỔNG doanh số mọi thương hiệu (đạt
 *    mốc nào nhân % mốc đó cho toàn bộ). Nếu có `brand`: % chỉ tính trên doanh số
 *    thương hiệu đó, hàng khác thưởng `other_profit_rate` % lợi nhuận.
 *  - tier: tra bảng bậc theo doanh số mọi thương hiệu.
 * Đơn đầu của khách mới tính như đơn thường (anh Philip chốt lại 15/12/2026).
 *
 * Lương cơ bản (lương cứng, khoản có `prorate` như P1) tính theo NGÀY CÔNG thực tế:
 * mức × ngày đi làm / ngày công chuẩn. Ngày chuẩn = thứ 2–thứ 7 của tháng; ngày đi làm
 * = ngày chuẩn đã qua (gồm hôm nay) − ngày nghỉ quản lý nhập → tự tăng mỗi ngày.
 *
 * Doanh số theo sale đứng tên đơn, cùng trạng thái/tháng VN với tab Doanh số nhân sự.
 */
import { toNumber } from '../orders/order-service.js';

export interface CommissionPlan {
  type: 'commission';
  effective_from: string;
  base?: number;
  hourly_rate?: number;
  tiers: Array<{ from: number; rate: number }>; // rate theo %, vd 0.6 = 0,6%
  brand?: string;
  other_profit_rate?: number; // %, chỉ dùng khi có brand
}
export interface TierPlan {
  type: 'tier';
  effective_from: string;
  tiers: Array<{ from: number; label: string; pay: Array<{ label: string; amount: number; prorate?: boolean }> }>;
}
export type PayrollPlan = CommissionPlan | TierPlan;

export interface PayrollOrder {
  status: string;
  totalAmount: number;
  totalAmountValue: unknown;
  discountAmount: unknown;
  items: Array<{ lineTotal: number; lineCost: unknown; product: { brand: { name: string } | null } | null }>;
}
interface PayLine { label: string; note: string | null; amount: number | null }

export interface Attendance { hours: number | null; days_off: number | null }

/** Ngày công chuẩn của tháng và số ngày đã qua tới hôm nay, theo lịch VN, nghỉ chủ nhật. */
export function workingDays(month: string, now = new Date()) {
  const today = new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
  const [year, monthNumber] = month.split('-').map(Number);
  let standard = 0, elapsed = 0;
  for (const d = new Date(Date.UTC(year, monthNumber - 1, 1)); d.getUTCMonth() === monthNumber - 1; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() === 0) continue;
    standard += 1;
    if (d.toISOString().slice(0, 10) <= today) elapsed += 1;
  }
  return { standard, elapsed };
}

export function planForMonth(plans: PayrollPlan[] | undefined, month: string): PayrollPlan | null {
  return [...(plans ?? [])]
    .filter((p) => p.effective_from <= month)
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0] ?? null;
}

/** Tách doanh số một thương hiệu và lợi nhuận hàng còn lại. */
function splitByBrand(orders: PayrollOrder[], brand: string) {
  let revenue = 0, otherProfit = 0, missingCost = 0;
  for (const o of orders) {
    const subtotal = o.items.reduce((s, i) => s + i.lineTotal, 0);
    // Chiết khấu cả đơn chia đều theo giá trị dòng hàng; phí ship không tính doanh số.
    const keep = subtotal > 0 ? Math.max(0, 1 - toNumber(o.discountAmount) / subtotal) : 1;
    for (const item of o.items) {
      const net = item.lineTotal * keep;
      if (item.product?.brand?.name?.trim().toLowerCase() === brand.toLowerCase()) revenue += net;
      else if (item.lineCost === null || item.lineCost === undefined) missingCost += 1;
      else otherProfit += net - toNumber(item.lineCost);
    }
  }
  return { revenue: Math.round(revenue), otherProfit: Math.max(0, otherProfit), missingCost };
}

function pickTier<T extends { from: number }>(tiers: T[], revenue: number) {
  const sorted = [...tiers].sort((a, b) => a.from - b.from);
  return {
    current: sorted.filter((t) => revenue >= t.from).at(-1) ?? null,
    next: sorted.find((t) => revenue < t.from) ?? null,
  };
}
const pct = (rate: number) => `${rate.toLocaleString('vi-VN')}%`;

export function computePayroll(
  plan: PayrollPlan, orders: PayrollOrder[], attendance: Attendance,
  calendar: { standard: number; elapsed: number },
) {
  const { hours } = attendance;
  const worked = Math.max(0, calendar.elapsed - (attendance.days_off ?? 0));
  const byDays = (label: string, amount: number): PayLine => ({
    label,
    note: `${worked.toLocaleString('vi-VN')}/${calendar.standard} ngày công × ${amount.toLocaleString('vi-VN')}đ`,
    amount: Math.round((amount * worked) / calendar.standard),
  });
  const inProgress = orders.filter((o) => !['completed', 'paid'].includes(o.status)).length;
  const lines: PayLine[] = [];

  const split = plan.type === 'commission' && plan.brand ? splitByBrand(orders, plan.brand) : null;
  const revenue = split ? split.revenue : orders.reduce((s, o) => s + Math.round(toNumber(o.totalAmountValue ?? o.totalAmount)), 0);

  if (plan.type === 'tier') {
    const { current, next } = pickTier(plan.tiers, revenue);
    for (const p of current?.pay ?? []) {
      if (p.amount) lines.push(p.prorate ? byDays(p.label, p.amount) : { label: p.label, note: null, amount: p.amount });
    }
    return result(current?.label ?? null, next && { label: next.label, from: next.from });
  }

  const { current, next } = pickTier(plan.tiers, revenue);

  if (plan.base) lines.push(byDays('Lương cơ bản', plan.base));
  if (plan.hourly_rate) {
    lines.push({
      label: 'Lương theo giờ',
      note: hours === null ? 'Chưa nhập giờ làm' : `${hours.toLocaleString('vi-VN')} giờ × ${plan.hourly_rate.toLocaleString('vi-VN')}đ`,
      amount: hours === null ? null : Math.round(hours * plan.hourly_rate),
    });
  }
  lines.push({
    label: split ? `Thưởng doanh số ${plan.brand}` : 'Thưởng doanh số',
    note: current ? `${pct(current.rate)} ${split ? 'doanh số' : 'tổng doanh số'}` : 'Chưa đạt mốc đầu tiên',
    amount: Math.round((revenue * (current?.rate ?? 0)) / 100),
  });
  if (split) {
    // Không trả lợi nhuận ra ngoài — nhân viên chỉ được thấy tiền thưởng.
    const rate = plan.other_profit_rate ?? 0;
    lines.push({ label: 'Thưởng hàng khác', note: `${pct(rate)} lợi nhuận`, amount: Math.round((split.otherProfit * rate) / 100) });
  }
  return result(current ? `Mức ${pct(current.rate)}` : null, next && { label: `mức ${pct(next.rate)}`, from: next.from });

  function result(level: string | null, nextTier: { label: string; from: number } | null) {
    return {
      total: lines.reduce((s, l) => s + (l.amount ?? 0), 0),
      lines,
      revenue,
      revenue_label: split && plan.type === 'commission' ? `Doanh số ${plan.brand}` : 'Tổng doanh số',
      missing_cost_lines: split?.missingCost ?? 0,
      level,
      next_tier: nextTier && { ...nextTier, remaining: nextTier.from - revenue },
      in_progress_orders: inProgress,
      hourly: plan.type === 'commission' && Boolean(plan.hourly_rate),
      hours,
      days: { ...calendar, off: attendance.days_off, worked },
    };
  }
}
