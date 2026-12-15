<script setup>
// Tab "Doanh số nhân sự" — owner/admin xem cả đội rồi bấm vào từng người,
// nhân viên vào thẳng phần của mình (backend cũng chặn, không chỉ ẩn ở đây).
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client';
import { useAuthStore } from '../stores/auth';
import { formatVND, formatVNDShort } from '../composables/useFormat';
import StaffSalesDetail from './StaffSalesDetail.vue';
import PayrollTeam from './PayrollTeam.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

// Tháng theo giờ VN, không theo múi giờ của máy người xem.
const vnNow = new Date(Date.now() + 7 * 3600_000);
const monthOptions = Array.from({ length: 13 }, (_, i) => {
  const d = new Date(Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth() - i, 1));
  const key = d.toISOString().slice(0, 7);
  return { key, label: `Tháng ${d.getUTCMonth() + 1}/${d.getUTCFullYear()}` };
});

const month = computed({
  get: () => (monthOptions.some((m) => m.key === route.query.month) ? route.query.month : monthOptions[0].key),
  set: (value) => router.replace({ query: { ...route.query, month: value } }),
});
const saleId = computed(() => (auth.isAdmin ? route.query.sale || '' : auth.user?.id || ''));

const overview = ref(null);
const detail = ref(null);
const loading = ref(false);
const errorMsg = ref('');
const exporting = ref(false);
const exportError = ref('');

let requestNo = 0;
async function load() {
  if (route.name !== 'reports') return; // query đổi vì đang rời trang
  const current = ++requestNo;
  loading.value = true;
  errorMsg.value = '';
  overview.value = null;
  detail.value = null;
  try {
    const path = saleId.value ? `/${encodeURIComponent(saleId.value)}` : '';
    const { data } = await api.get(`/sale-app/reports/staff-sales${path}`, { params: { month: month.value } });
    if (current !== requestNo) return; // đã đổi tháng/nhân viên trong lúc chờ
    if (saleId.value) detail.value = data;
    else overview.value = data;
  } catch (err) {
    if (current === requestNo) errorMsg.value = err.response?.data?.error || 'Không tải được doanh số nhân sự';
  } finally {
    if (current === requestNo) loading.value = false;
  }
}
watch([month, saleId], load);
onMounted(load);

const openStaff = (id) => router.push({ query: { ...route.query, sale: id } });
function backToTeam() {
  const { sale, ...query } = route.query;
  router.push({ query });
}

async function exportExcel() {
  exporting.value = true;
  exportError.value = '';
  try {
    const { data } = await api.get('/sale-app/reports/staff-sales', {
      params: { month: month.value, format: 'xlsx' }, responseType: 'blob', timeout: 60000,
    });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Doanh-so-nhan-su-${month.value}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {
    exportError.value = 'Không xuất được Excel. Anh/chị vui lòng thử lại.';
  } finally {
    exporting.value = false;
  }
}

const kpis = computed(() => {
  const t = overview.value?.totals;
  if (!t) return [];
  return [
    { label: 'Doanh số', value: formatVND(t.revenue), hint: `${t.order_count} đơn · đang xử lý ${formatVNDShort(t.in_progress_revenue)}` },
    { label: 'Khách cũ', value: `${t.old_customers} KH`, hint: formatVND(t.old_revenue) },
    { label: 'Khách mới', value: `${t.new_customers} KH`, hint: formatVND(t.new_revenue) },
    { label: 'Còn nợ', value: formatVND(t.debt), hint: `Quá hạn ${formatVND(t.overdue)}` },
  ];
});
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-center gap-2">
      <button
        v-if="auth.isAdmin && saleId"
        @click="backToTeam"
        class="h-11 lg:h-9 px-3 rounded-full text-xs font-semibold border border-line-300 bg-white text-ink-primary hover:border-royal-700 active:bg-surface-soft"
      >
        ← Cả đội
      </button>
      <label class="sr-only" for="staff-sales-month">Chọn tháng</label>
      <select
        id="staff-sales-month"
        v-model="month"
        class="h-11 lg:h-9 px-3 rounded-full text-xs font-semibold border border-line-300 bg-white text-ink-primary"
      >
        <option v-for="m in monthOptions" :key="m.key" :value="m.key">{{ m.label }}</option>
      </select>
      <button
        @click="exportExcel"
        :disabled="exporting"
        class="h-11 lg:h-9 px-4 rounded-full text-xs font-semibold bg-royal-700 text-white hover:bg-royal-800 active:bg-royal-800 disabled:opacity-60 sm:ml-auto"
      >
        {{ exporting ? 'Đang xuất…' : auth.isAdmin ? 'Xuất Excel cả đội' : 'Xuất Excel' }}
      </button>
    </div>
    <p v-if="exportError" role="alert" class="text-sm text-red-700">{{ exportError }}</p>

    <div v-if="errorMsg" class="bg-red-50 border border-red-200 text-red-700 rounded-card p-4 text-sm">
      {{ errorMsg }}
      <button @click="load" class="block mt-2 underline font-medium">Thử lại</button>
    </div>

    <div v-else-if="loading" class="space-y-5" aria-busy="true">
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div v-for="i in 4" :key="i" class="h-28 bg-white rounded-card border border-line-200 animate-pulse"></div>
      </div>
      <div class="h-72 bg-white rounded-card border border-line-200 animate-pulse"></div>
    </div>

    <StaffSalesDetail v-else-if="detail" :detail="detail" />

    <template v-else-if="overview">
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div v-for="k in kpis" :key="k.label" class="bg-white border border-line-200 rounded-card p-4 lg:p-5 shadow-card min-w-0">
          <div class="text-[13px] text-ink-secondary font-medium mb-1">{{ k.label }}</div>
          <div class="text-base sm:text-lg lg:text-2xl font-bold text-ink-primary leading-tight tabular-nums whitespace-nowrap">{{ k.value }}</div>
          <div class="mt-2 text-[11px] text-ink-secondary">{{ k.hint }}</div>
        </div>
      </div>

      <div class="bg-white border border-line-200 rounded-card shadow-card">
        <div class="p-5 pb-3">
          <div class="text-sm font-semibold text-ink-primary">Doanh số từng nhân viên</div>
          <div class="text-[11px] text-ink-secondary mt-0.5">
            Tính theo sale đứng tên đơn, số có VAT, không gồm đơn nháp, huỷ, hoàn. Bấm vào một người để xem chi tiết.
          </div>
        </div>

        <div v-if="!overview.staff.length" class="py-12 text-center text-sm text-ink-secondary">
          <svg class="w-12 h-12 mx-auto mb-3 text-ink-disabled" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M18 20V10M12 20V4M6 20v-6"/></svg>
          Tháng này chưa có đơn hàng nào
        </div>

        <template v-else>
          <!-- Máy tính -->
          <div class="hidden lg:block overflow-x-auto">
            <table class="w-full text-sm">
              <thead>
                <tr class="text-left text-[11px] text-ink-secondary border-y border-line-200 bg-surface-50">
                  <th class="px-5 py-2.5 font-semibold">Nhân viên</th>
                  <th class="px-3 py-2.5 font-semibold text-right">Doanh số</th>
                  <th class="px-3 py-2.5 font-semibold text-right">Đơn</th>
                  <th class="px-3 py-2.5 font-semibold text-right">Khách cũ</th>
                  <th class="px-3 py-2.5 font-semibold text-right">Khách mới</th>
                  <th class="px-3 py-2.5 font-semibold text-right">Khách chung</th>
                  <th class="px-3 py-2.5 font-semibold text-right">Đã thu</th>
                  <th class="px-3 py-2.5 font-semibold text-right">Còn nợ</th>
                  <th class="px-5 py-2.5 font-semibold text-right">Quá hạn</th>
                </tr>
              </thead>
              <tbody class="tabular-nums">
                <tr
                  v-for="s in overview.staff"
                  :key="s.sale_id"
                  @click="openStaff(s.sale_id)"
                  class="border-b border-line-200 hover:bg-surface-soft cursor-pointer"
                >
                  <td class="px-5 py-3">
                    <button class="font-semibold text-left hover:underline" :class="s.sale_id === 'unassigned' ? 'text-amber-600' : 'text-royal-700'">{{ s.name }}</button>
                    <div v-if="s.needs_check" class="text-[11px] text-amber-600">{{ s.needs_check }} đơn cần đối soát</div>
                  </td>
                  <td class="px-3 py-3 text-right font-bold text-ink-primary whitespace-nowrap">{{ formatVND(s.revenue) }}</td>
                  <td class="px-3 py-3 text-right">{{ s.order_count }}</td>
                  <td v-for="kind in ['old', 'new', 'shared']" :key="kind" class="px-3 py-3 text-right whitespace-nowrap">
                    {{ s[`${kind}_customers`] }}
                    <div class="text-[11px] text-ink-secondary">{{ formatVNDShort(s[`${kind}_revenue`]) }}</div>
                  </td>
                  <td class="px-3 py-3 text-right whitespace-nowrap">{{ formatVND(s.paid) }}</td>
                  <td class="px-3 py-3 text-right whitespace-nowrap">{{ formatVND(s.debt) }}</td>
                  <td class="px-5 py-3 text-right whitespace-nowrap" :class="s.overdue ? 'text-red-600 font-semibold' : ''">{{ formatVND(s.overdue) }}</td>
                </tr>
              </tbody>
              <tfoot class="tabular-nums">
                <tr class="font-bold text-ink-primary bg-surface-50">
                  <td class="px-5 py-3">Tổng cộng</td>
                  <td class="px-3 py-3 text-right whitespace-nowrap">{{ formatVND(overview.totals.revenue) }}</td>
                  <td class="px-3 py-3 text-right">{{ overview.totals.order_count }}</td>
                  <td v-for="kind in ['old', 'new', 'shared']" :key="kind" class="px-3 py-3 text-right">{{ overview.totals[`${kind}_customers`] }}</td>
                  <td class="px-3 py-3 text-right whitespace-nowrap">{{ formatVND(overview.totals.paid) }}</td>
                  <td class="px-3 py-3 text-right whitespace-nowrap">{{ formatVND(overview.totals.debt) }}</td>
                  <td class="px-5 py-3 text-right whitespace-nowrap">{{ formatVND(overview.totals.overdue) }}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <!-- Điện thoại -->
          <div class="lg:hidden divide-y divide-line-200 border-t border-line-200">
            <button
              v-for="s in overview.staff"
              :key="s.sale_id"
              @click="openStaff(s.sale_id)"
              class="w-full text-left px-4 py-3 active:bg-surface-soft"
              style="touch-action: manipulation"
            >
              <div class="flex items-baseline justify-between gap-3">
                <span class="text-sm font-semibold truncate" :class="s.sale_id === 'unassigned' ? 'text-amber-600' : 'text-ink-primary'">{{ s.name }}</span>
                <span class="text-sm font-bold text-royal-700 tabular-nums whitespace-nowrap">{{ formatVND(s.revenue) }}</span>
              </div>
              <div class="mt-1 text-xs text-ink-secondary">
                {{ s.order_count }} đơn · {{ s.old_customers }} khách cũ · {{ s.new_customers }} mới · {{ s.shared_customers }} chung
              </div>
              <div class="mt-0.5 text-xs text-ink-secondary">
                Còn nợ {{ formatVND(s.debt) }}<span v-if="s.overdue" class="text-red-600"> · quá hạn {{ formatVND(s.overdue) }}</span>
              </div>
              <div v-if="s.needs_check" class="mt-0.5 text-xs text-amber-600">{{ s.needs_check }} đơn cần đối soát</div>
            </button>
          </div>
          <p class="px-5 py-3 text-[11px] text-ink-secondary">
            Dòng tổng đếm mỗi khách một lần, nên có thể nhỏ hơn số khách cộng từng người khi có khách chung.
          </p>
        </template>
      </div>

      <PayrollTeam v-if="auth.isAdmin" :month="month" />
    </template>
  </div>
</template>
