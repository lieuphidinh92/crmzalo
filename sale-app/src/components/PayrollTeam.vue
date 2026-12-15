<script setup>
// Bảng lương tạm tính cả đội + ô nhập giờ làm — chỉ owner/admin (backend cũng chặn).
import { ref, watch, onMounted } from 'vue';
import { api } from '../api/client';
import { formatVND } from '../composables/useFormat';
import PayrollBreakdown from './PayrollBreakdown.vue';

const props = defineProps({ month: { type: String, required: true } });

const staff = ref([]);
const loading = ref(true);
const errorMsg = ref('');
const openId = ref('');
const hourText = ref({});
const saving = ref('');
const hourError = ref({});

const toText = (hours) => (hours === null ? '' : String(hours).replace('.', ','));

let requestNo = 0;
async function load() {
  const current = ++requestNo;
  loading.value = true;
  errorMsg.value = '';
  hourError.value = {};
  try {
    const { data } = await api.get('/sale-app/payroll', { params: { month: props.month } });
    if (current !== requestNo) return;
    staff.value = data.staff;
    hourText.value = Object.fromEntries(data.staff.map((s) => [s.user_id, toText(s.hours)]));
  } catch (err) {
    if (current === requestNo) errorMsg.value = err.response?.data?.error || 'Không tải được bảng lương';
  } finally {
    if (current === requestNo) loading.value = false;
  }
}
watch(() => props.month, load);
onMounted(load);

async function saveHours(person) {
  const id = person.user_id;
  const month = props.month;
  const text = (hourText.value[id] ?? '').trim();
  // Chỉ nhận "176" hoặc "176,5"; không đoán khi gõ lạ như "1.760".
  if (text && !/^\d{1,3}([.,]\d{1,2})?$/.test(text)) {
    hourError.value[id] = 'Nhập số giờ, ví dụ 176 hoặc 176,5';
    return;
  }
  saving.value = id;
  hourError.value[id] = '';
  try {
    const { data } = await api.put('/sale-app/payroll/hours', {
      month, user_id: id, hours: text ? Number(text.replace(',', '.')) : null,
    });
    if (month !== props.month) return;
    staff.value = staff.value.map((s) => (s.user_id === id && data.payroll ? data.payroll : s));
    hourText.value[id] = toText(data.payroll?.hours ?? null);
  } catch (err) {
    hourError.value[id] = err.response?.data?.error || 'Không lưu được, thử lại';
  } finally {
    saving.value = '';
  }
}
</script>

<template>
  <section v-if="loading || errorMsg || staff.length" class="rounded-card border border-line-200 bg-white shadow-card">
    <div class="p-5 pb-3">
      <h3 class="text-sm font-semibold text-ink-primary">Lương tạm tính</h3>
      <p class="mt-0.5 text-[11px] text-ink-secondary">Nhân viên chỉ thấy lương của mình ở màn hình chính. Bấm vào một người để xem từng khoản.</p>
    </div>
    <div v-if="loading" class="mx-5 mb-5 h-32 animate-pulse rounded-input bg-surface-soft"></div>
    <div v-else-if="errorMsg" class="px-5 pb-5 text-sm text-red-700">
      {{ errorMsg }} <button class="font-medium underline" @click="load">Thử lại</button>
    </div>
    <ul v-else class="divide-y divide-line-200 border-t border-line-200">
      <li v-for="s in staff" :key="s.user_id" class="px-5 py-3">
        <button
          class="flex min-h-11 w-full items-center justify-between gap-3 text-left active:opacity-70"
          :aria-expanded="openId === s.user_id"
          @click="openId = openId === s.user_id ? '' : s.user_id"
        >
          <span class="min-w-0">
            <span class="block text-sm font-semibold text-royal-700">{{ s.name }}</span>
            <span class="block text-[11px] text-ink-secondary">{{ s.level || 'Chưa đạt mốc' }} · {{ s.revenue_label }} {{ formatVND(s.revenue) }}</span>
          </span>
          <span class="shrink-0 text-right">
            <span class="block text-sm font-bold text-ink-primary tabular-nums">{{ formatVND(s.total) }}</span>
            <span v-if="s.hourly && s.hours === null" class="block text-[11px] text-amber-600">chưa gồm lương giờ</span>
          </span>
        </button>
        <form v-if="s.hourly" class="mt-2 flex flex-wrap items-center gap-2" @submit.prevent="saveHours(s)">
          <label :for="`hours-${s.user_id}`" class="text-xs text-ink-secondary">Tổng giờ làm trong tháng</label>
          <input
            :id="`hours-${s.user_id}`"
            v-model="hourText[s.user_id]"
            type="text"
            inputmode="decimal"
            placeholder="176"
            class="h-11 w-24 rounded-input border border-line-300 px-3 text-right text-base tabular-nums lg:h-9 lg:text-sm"
          />
          <button
            type="submit"
            :disabled="saving === s.user_id"
            class="h-11 rounded-input bg-royal-700 px-4 text-xs font-semibold text-white active:bg-royal-800 disabled:opacity-60 lg:h-9"
          >
            {{ saving === s.user_id ? 'Đang lưu…' : 'Lưu giờ' }}
          </button>
          <span v-if="hourError[s.user_id]" role="alert" class="w-full text-xs text-red-700">{{ hourError[s.user_id] }}</span>
        </form>
        <PayrollBreakdown v-if="openId === s.user_id" :data="s" class="mt-4 mb-2" />
      </li>
    </ul>
  </section>
</template>
