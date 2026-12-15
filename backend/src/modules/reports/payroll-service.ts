/**
 * Lương tạm tính theo tháng — cơ chế do anh Philip gửi & chốt 15/12/2026.
 *
 * MỨC LƯƠNG KHÔNG nằm trong code: lưu ở `app_settings` (key `payroll_plans`), mỗi
 * người là danh sách cơ chế theo tháng hiệu lực → đổi mức không làm sai tháng cũ.
 *
 * Hai loại cơ chế:
 *  - commission: lương cứng hoặc lương giờ + % doanh số nhãn chính (đạt mốc nào nhân
 *    % mốc đó cho TOÀN BỘ) + % lợi nhuận hàng khác. Đơn đầu của khách để riêng,
 *    chưa tính (chờ tỉ lệ riêng).
 *  - tier: tra bảng bậc theo doanh số mọi thương hiệu, gồm cả đơn đầu.
 *
 * Doanh số theo sale đứng tên đơn, cùng trạng thái/tháng VN với tab Doanh số nhân sự.
 */
import { toNumber } from '../orders/order-service.js';

export interface CommissionPlan {
  type: 'commission';
  effective_from: string;
  base?: number;
  hourly_rate?: number;
  brand: string;
  tiers: Array<{ from: number; rate: number }>; // rate theo %, vd 0.6 = 0,6%
  other_profit_rate: number; // %, vd 15
}
export interface TierPlan {
  type: 'tier';
  effective_from: string;
  tiers: Array<{ from: number; label: string; pay: Array<{ label: string; amount: number }> }>;
}
export type PayrollPlan = CommissionPlan | TierPlan;

export interface PayrollOrder {
  id: string;
  status: string;
  totalAmount: number;
  totalAmountValue: unknown;
  discountAmount: unknown;
  items: Array<{ lineTotal: number; lineCost: unknown; product: { brand: { name: string } | null } | null }>;
}
interface PayLine { label: string; note: string | null; amount: number | null }

export function planForMonth(plans: PayrollPlan[] | undefined, month: string): PayrollPlan | null {
  return [...(plans ?? [])]
    .filter((p) => p.effective_from <= month)
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0] ?? null;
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
  plan: PayrollPlan, orders: PayrollOrder[], firstOrderIds: Set<string>, hours: number | null,
) {
  const inProgress = orders.filter((o) => !['completed', 'paid'].includes(o.status)).length;
  const lines: PayLine[] = [];

  if (plan.type === 'tier') {
    const revenue = orders.reduce((s, o) => s + Math.round(toNumber(o.totalAmountValue ?? o.totalAmount)), 0);
    const { current, next } = pickTier(plan.tiers, revenue);
    for (const p of current?.pay ?? []) if (p.amount) lines.push({ label: p.label, note: null, amount: p.amount });
    return result(revenue, 'Doanh số xét bậc', current?.label ?? null,
      next && { label: next.label, from: next.from }, { count: 0, amount: 0 }, 0);
  }

  let brandRevenue = 0, otherProfit = 0, missingCost = 0;
  const first = { count: 0, amount: 0 };
  for (const o of orders) {
    const subtotal = o.items.reduce((s, i) => s + i.lineTotal, 0);
    // Chiết khấu cả đơn chia đều theo giá trị dòng hàng; phí ship không tính doanh số.
    const keep = subtotal > 0 ? Math.max(0, 1 - toNumber(o.discountAmount) / subtotal) : 1;
    if (firstOrderIds.has(o.id)) {
      first.count += 1;
      first.amount += subtotal * keep;
      continue;
    }
    for (const item of o.items) {
      const net = item.lineTotal * keep;
      if (item.product?.brand?.name?.trim().toLowerCase() === plan.brand.toLowerCase()) brandRevenue += net;
      else if (item.lineCost === null || item.lineCost === undefined) missingCost += 1;
      else otherProfit += net - toNumber(item.lineCost);
    }
  }
  brandRevenue = Math.round(brandRevenue);
  first.amount = Math.round(first.amount);
  const { current, next } = pickTier(plan.tiers, brandRevenue);

  if (plan.base) lines.push({ label: 'Lương cứng', note: null, amount: plan.base });
  if (plan.hourly_rate) {
    lines.push({
      label: 'Lương theo giờ',
      note: hours === null ? 'Chưa nhập giờ làm' : `${hours.toLocaleString('vi-VN')} giờ × ${plan.hourly_rate.toLocaleString('vi-VN')}đ`,
      amount: hours === null ? null : Math.round(hours * plan.hourly_rate),
    });
  }
  lines.push({
    label: `Thưởng doanh số ${plan.brand}`,
    note: current ? `${pct(current.rate)} doanh số` : 'Chưa đạt mốc đầu tiên',
    amount: Math.round((brandRevenue * (current?.rate ?? 0)) / 100),
  });
  // Không trả lợi nhuận ra ngoài — nhân viên chỉ được thấy tiền thưởng.
  lines.push({
    label: 'Thưởng hàng thương mại khác',
    note: `${pct(plan.other_profit_rate)} lợi nhuận`,
    amount: Math.round((Math.max(0, otherProfit) * plan.other_profit_rate) / 100),
  });
  return result(brandRevenue, `Doanh số ${plan.brand}`, current ? `Mức ${pct(current.rate)}` : null,
    next && { label: `mức ${pct(next.rate)}`, from: next.from }, first, missingCost);

  function result(
    revenue: number, revenueLabel: string, level: string | null,
    nextTier: { label: string; from: number } | null, firstOrders: { count: number; amount: number }, missing: number,
  ) {
    return {
      total: lines.reduce((s, l) => s + (l.amount ?? 0), 0),
      lines,
      revenue,
      revenue_label: revenueLabel,
      level,
      next_tier: nextTier && { ...nextTier, remaining: nextTier.from - revenue },
      first_orders: firstOrders,
      in_progress_orders: inProgress,
      missing_cost_lines: missing,
      hourly: plan.type === 'commission' && Boolean(plan.hourly_rate),
      hours,
    };
  }
}
