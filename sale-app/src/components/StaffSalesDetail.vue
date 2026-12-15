<script setup>
import { ref, computed, watch } from 'vue';
import { formatVND, formatVNDShort, formatDateVN, statusLabel, statusColor } from '../composables/useFormat';

const props = defineProps({ detail: { type: Object, required: true } });

const customerFilter = ref('all');
watch(() => props.detail, () => { customerFilter.value = 'all'; });

const s = computed(() => props.detail.summary);
const kpis = computed(() => [
  { label: 'Doanh số', value: formatVND(s.value.revenue), hint: `${s.value.order_count} đơn · ${s.value.customer_count} khách` },
  { label: 'Đã hoàn tất', value: formatVND(s.value.completed_revenue), hint: `Đang xử lý ${formatVND(s.value.in_progress_revenue)}` },
  { label: 'Đã thu', value: formatVND(s.value.paid), hint: 'Tính đến hiện tại' },
  { label: 'Còn nợ', value: formatVND(s.value.debt), hint: `Quá hạn ${formatVND(s.value.overdue)}`, alert: s.value.overdue > 0 },
]);
const filters = computed(() => [
  { key: 'all', label: 'Tất cả', count: s.value.customer_count, revenue: s.value.revenue },
  { key: 'old', label: 'Khách cũ', count: s.value.old_customers, revenue: s.value.old_revenue },
  { key: 'new', label: 'Khách mới', count: s.value.new_customers, revenue: s.value.new_revenue },
  { key: 'shared', label: 'Khách chung', count: s.value.shared_customers, revenue: s.value.shared_revenue },
]);
const customers = computed(() => props.detail.customers.filter((c) => {
  if (customerFilter.value === 'old') return !c.is_new;
  if (customerFilter.value === 'new') return c.is_new;
  if (customerFilter.value === 'shared') return c.is_shared;
  return true;
}));
const otherSales = (c) => c.other_sales
  .map((o) => (!o.revenue ? o.name : `${o.name} (${formatVNDShort(o.revenue)} tháng này)`))
  .join(', ');
</script>

<template>
  <div class="space-y-5">
    <h2 class="text-lg font-bold text-ink-primary">{{ detail.name }}</h2>

    <div v-if="s.needs_check" class="bg-amber-50 border border-amber-500/40 rounded-card p-4 text-sm text-ink-primary">
      {{ s.needs_check }} đơn có số đã thu + còn nợ không khớp tổng đơn. Nên đối soát trước khi chốt lương.
    </div>

    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div v-for="k in kpis" :key="k.label" class="bg-white border border-line-200 rounded-card p-4 lg:p-5 shadow-card min-w-0">
        <div class="text-[13px] text-ink-secondary font-medium mb-1">{{ k.label }}</div>
        <div class="text-base sm:text-lg lg:text-2xl font-bold text-ink-primary leading-tight tabular-nums whitespace-nowrap">{{ k.value }}</div>
        <div class="mt-2 text-[11px]" :class="k.alert ? 'text-red-600 font-medium' : 'text-ink-secondary'">{{ k.hint }}</div>
      </div>
    </div>

    <div v-if="!detail.orders.length" class="bg-white border border-line-200 rounded-card shadow-card py-12 text-center text-sm text-ink-secondary">
      <svg class="w-12 h-12 mx-auto mb-3 text-ink-disabled" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M18 20V10M12 20V4M6 20v-6"/></svg>
      Tháng này chưa có đơn hàng nào
    </div>

    <template v-else>
      <div class="grid lg:grid-cols-2 gap-5">
        <section class="bg-white border border-line-200 rounded-card p-5 shadow-card">
          <h3 class="text-sm font-semibold text-ink-primary mb-3">Theo thương hiệu</h3>
          <p v-if="!detail.brands.length" class="text-sm text-ink-secondary">Chưa có đơn tính doanh số</p>
          <ul v-else class="space-y-2.5">
            <li v-for="b in detail.brands" :key="b.name">
              <div class="flex items-center justify-between gap-3 text-xs mb-1">
                <span class="font-medium text-ink-primary truncate">{{ b.name }}</span>
                <span class="shrink-0 tabular-nums text-ink-secondary">
                  {{ formatVND(b.revenue) }} <b class="ml-1 text-royal-700">{{ b.share_pct.toFixed(1) }}%</b>
                </span>
              </div>
              <div class="h-1.5 bg-surface-soft rounded-full overflow-hidden">
                <div class="h-full bg-royal-700 rounded-full" :style="{ width: `${Math.min(100, Math.max(0, b.share_pct))}%` }"></div>
              </div>
            </li>
          </ul>
        </section>

        <section class="bg-white border border-line-200 rounded-card p-5 shadow-card">
          <h3 class="text-sm font-semibold text-ink-primary mb-3">Theo trạng thái đơn</h3>
          <ul class="divide-y divide-line-200">
            <li v-for="x in detail.statuses" :key="x.status" class="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span class="min-w-0">
                <span class="inline-block px-2 py-0.5 rounded-full text-xs font-medium" :class="statusColor(x.status)">{{ statusLabel(x.status) }}</span>
                <span v-if="!x.counted" class="ml-2 text-[11px] text-ink-secondary">không tính doanh số</span>
              </span>
              <span class="text-right tabular-nums shrink-0" :class="x.counted ? 'text-ink-primary' : 'text-ink-disabled'">
                <b>{{ formatVND(x.amount) }}</b>
                <span class="block text-[11px] text-ink-secondary">{{ x.order_count }} đơn</span>
              </span>
            </li>
          </ul>
        </section>
      </div>

      <section class="bg-white border border-line-200 rounded-card shadow-card">
        <div class="p-5 pb-3">
          <h3 class="text-sm font-semibold text-ink-primary">Khách hàng</h3>
          <p class="text-[11px] text-ink-secondary mt-0.5">
            Khách mới: có đơn đầu tiên với công ty trong tháng. Khách chung: từng mua qua từ 2 sale trở lên, mỗi sale chỉ tính đơn mình đứng tên.
          </p>
          <div class="flex gap-1.5 mt-3 overflow-x-auto">
            <button
              v-for="f in filters"
              :key="f.key"
              @click="customerFilter = f.key"
              :aria-pressed="customerFilter === f.key"
              class="h-11 lg:h-9 px-3 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 active:opacity-80"
              :class="customerFilter === f.key ? 'bg-royal-700 text-white border-royal-700' : 'bg-white text-ink-primary border-line-300'"
            >
              {{ f.label }} {{ f.count }} · {{ formatVNDShort(f.revenue) }}
            </button>
          </div>
        </div>
        <p v-if="!customers.length" class="px-5 pb-6 pt-2 text-sm text-ink-secondary">Không có khách nào trong nhóm này</p>
        <ul v-else class="divide-y divide-line-200 border-t border-line-200 max-h-[480px] overflow-y-auto">
          <li v-for="c in customers" :key="c.id" class="flex items-start justify-between gap-3 px-5 py-3">
            <div class="min-w-0">
              <div class="text-sm font-medium text-ink-primary break-words">{{ c.name }}</div>
              <div class="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-secondary">
                <span class="px-1.5 py-0.5 rounded font-medium" :class="c.is_new ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-700'">{{ c.is_new ? 'Mới' : 'Cũ' }}</span>
                <span v-if="c.is_shared" class="px-1.5 py-0.5 rounded font-medium bg-amber-100 text-amber-600">Chung</span>
                <span v-if="c.is_shared">với {{ otherSales(c) }}</span>
              </div>
            </div>
            <div class="text-right shrink-0 tabular-nums">
              <div class="text-sm font-bold text-royal-700">{{ formatVND(c.revenue) }}</div>
              <div class="text-[11px] text-ink-secondary">{{ c.order_count }} đơn</div>
              <div v-if="c.debt" class="text-[11px]" :class="c.overdue ? 'text-red-600' : 'text-ink-secondary'">Nợ {{ formatVND(c.debt) }}</div>
            </div>
          </li>
        </ul>
      </section>

      <section class="bg-white border border-line-200 rounded-card shadow-card">
        <h3 class="p-5 pb-3 text-sm font-semibold text-ink-primary">Đơn hàng trong tháng ({{ detail.orders.length }})</h3>
        <ul class="divide-y divide-line-200 border-t border-line-200 max-h-[560px] overflow-y-auto">
          <li v-for="o in detail.orders" :key="o.id">
            <RouterLink :to="`/orders/${o.id}`" class="flex items-start justify-between gap-3 px-5 py-3 hover:bg-surface-soft active:bg-surface-soft" style="touch-action: manipulation">
              <div class="min-w-0">
                <div class="text-sm font-medium text-ink-primary break-words">{{ o.code }} · {{ o.customer }}</div>
                <div class="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-secondary">
                  {{ formatDateVN(o.date) }}
                  <span class="px-1.5 py-0.5 rounded font-medium" :class="statusColor(o.status)">{{ statusLabel(o.status) }}</span>
                  <span v-if="o.needs_check" class="text-amber-600 font-medium">Cần đối soát</span>
                </div>
              </div>
              <div class="text-right shrink-0 tabular-nums">
                <div class="text-sm font-bold" :class="o.counted ? 'text-ink-primary' : 'text-ink-disabled line-through'">{{ formatVND(o.total) }}</div>
                <div v-if="o.counted && o.debt" class="text-[11px]" :class="o.overdue_days ? 'text-red-600' : 'text-ink-secondary'">
                  Nợ {{ formatVND(o.debt) }}<span v-if="o.overdue_days"> · quá {{ o.overdue_days }} ngày</span>
                </div>
              </div>
            </RouterLink>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>
