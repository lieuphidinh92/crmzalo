<script setup>
// "Lương tạm tính" ở đầu màn hình chính. Người không có cơ chế lương → không hiện gì.
// Tự tải lại mỗi phút khi đang mở, và ngay khi quay lại màn hình/tab.
import { ref, computed, watch, onMounted, onActivated, onDeactivated, onUnmounted } from 'vue';
import dayjs from 'dayjs';
import { api } from '../../api/client';
import { formatVND } from '../../composables/useFormat';
import PayrollBreakdown from '../PayrollBreakdown.vue';

const REFRESH_MS = 60_000;
const vnMonth = (back) => {
  const now = new Date(Date.now() + 7 * 3600_000);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7);
};

const back = ref(0); // 0 = tháng này, 1 = tháng trước
const payroll = ref(null);
const month = ref('');
const updatedAt = ref('');
const loaded = ref(false);
const failed = ref(false);
const hourMissing = computed(() => payroll.value?.hourly && payroll.value.hours === null);

let requestNo = 0;
async function load() {
  const current = ++requestNo;
  try {
    const { data } = await api.get('/sale-app/payroll/me', { params: { month: vnMonth(back.value) } });
    if (current !== requestNo) return;
    payroll.value = data.payroll;
    month.value = data.month;
    updatedAt.value = data.updated_at;
    failed.value = false;
    loaded.value = true;
  } catch {
    if (current === requestNo) failed.value = true;
  }
}
watch(back, load);

let timer = null;
function start() {
  stop();
  timer = setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
  document.addEventListener('visibilitychange', onVisible);
}
function stop() {
  clearInterval(timer);
  timer = null;
  document.removeEventListener('visibilitychange', onVisible);
}
function onVisible() {
  if (!document.hidden) load();
}
// Màn hình chính được KeepAlive giữ lại: rời màn thì ngừng gọi, quay lại thì tải mới.
let mounted = false;
onMounted(() => { load(); start(); });
onActivated(() => { if (mounted) { load(); start(); } mounted = true; });
onDeactivated(stop);
onUnmounted(stop);
</script>

<template>
  <section v-if="payroll || (loaded && back === 1)" class="rounded-card border border-line-200 bg-white p-4 shadow-card lg:p-5" aria-labelledby="payroll-title">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="payroll-title" class="text-xs font-bold uppercase tracking-wide text-ink-secondary">
          Lương tạm tính tháng {{ dayjs(`${month}-01`).format('M/YYYY') }}
        </h2>
        <div v-if="payroll" class="mt-1 text-2xl font-bold text-royal-700 tabular-nums lg:text-3xl">{{ formatVND(payroll.total) }}</div>
        <p v-if="hourMissing" class="text-xs font-medium text-amber-600">Chưa gồm lương theo giờ</p>
      </div>
      <div class="flex rounded-input bg-surface-soft p-0.5 text-xs">
        <button
          v-for="(label, index) in ['Tháng này', 'Tháng trước']"
          :key="label"
          @click="back = index"
          :aria-pressed="back === index"
          class="h-10 rounded-input px-3 active:opacity-70 lg:h-8"
          :class="back === index ? 'bg-white font-semibold text-ink-primary shadow-card' : 'text-ink-secondary'"
        >
          {{ label }}
        </button>
      </div>
    </div>
    <PayrollBreakdown v-if="payroll" :data="payroll" class="mt-4" />
    <p v-else class="mt-3 text-sm text-ink-secondary">Chưa có dữ liệu lương cho tháng này.</p>
    <p class="mt-3 text-[11px]" :class="failed ? 'text-amber-600' : 'text-ink-secondary'">
      <template v-if="failed">Không lấy được số mới, đang hiện số lúc {{ dayjs(updatedAt).format('HH:mm DD/MM') }}.</template>
      <template v-else>Cập nhật {{ dayjs(updatedAt).format('HH:mm') }}. Số tạm tính, thay đổi khi có đơn mới, huỷ hoặc hoàn.</template>
    </p>
  </section>
</template>
