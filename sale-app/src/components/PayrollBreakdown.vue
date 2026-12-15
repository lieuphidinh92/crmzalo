<script setup>
// Các khoản lương + tiến độ lên mức kế tiếp. Dùng chung cho thẻ ở màn hình chính
// của nhân viên và bảng lương của quản lý.
import { computed } from 'vue';
import { formatVND } from '../composables/useFormat';

const props = defineProps({ data: { type: Object, required: true } });

const progress = computed(() => {
  const next = props.data.next_tier;
  return next ? Math.min(100, Math.max(0, (props.data.revenue / next.from) * 100)) : 100;
});
</script>

<template>
  <div class="grid gap-4 lg:grid-cols-2 lg:gap-8">
    <div>
      <div class="flex items-baseline justify-between gap-3 text-sm">
        <span class="text-ink-secondary">{{ data.revenue_label }}</span>
        <span class="font-bold text-ink-primary tabular-nums whitespace-nowrap">{{ formatVND(data.revenue) }}</span>
      </div>
      <div class="mt-2 h-2 overflow-hidden rounded-full bg-surface-soft">
        <div class="h-full rounded-full bg-royal-600" :style="{ width: `${progress}%` }"></div>
      </div>
      <p class="mt-2 text-xs text-ink-secondary">
        <template v-if="data.level">Đang ở <b class="text-ink-primary">{{ data.level }}</b>. </template>
        <template v-if="data.next_tier">
          Thêm <b class="text-royal-700 tabular-nums">{{ formatVND(data.next_tier.remaining) }}</b> để lên {{ data.next_tier.label }}.
        </template>
        <template v-else>Đã đạt mức cao nhất.</template>
      </p>
      <ul class="mt-3 space-y-1 text-xs text-ink-secondary">
        <li v-if="!data.hourly">
          Lương cơ bản tính đến hôm nay<template v-if="data.days.off">, đã trừ {{ data.days.off.toLocaleString('vi-VN') }} ngày nghỉ</template><template v-else>, chưa ghi nhận ngày nghỉ nào</template>.
        </li>
        <li v-if="data.in_progress_orders">{{ data.in_progress_orders }} đơn đang xử lý đã được tính tạm.</li>
        <li v-if="data.missing_cost_lines" class="text-amber-600">{{ data.missing_cost_lines }} dòng hàng chưa có giá vốn nên chưa tính thưởng.</li>
      </ul>
    </div>
    <ul class="divide-y divide-line-200">
      <li v-for="line in data.lines" :key="line.label" class="flex items-baseline justify-between gap-3 py-2 text-sm first:pt-0">
        <span class="min-w-0">
          <span class="text-ink-primary">{{ line.label }}</span>
          <span v-if="line.note" class="block text-[11px]" :class="line.amount === null ? 'text-amber-600' : 'text-ink-secondary'">{{ line.note }}</span>
        </span>
        <span class="shrink-0 font-semibold text-ink-primary tabular-nums">{{ line.amount === null ? '—' : formatVND(line.amount) }}</span>
      </li>
    </ul>
  </div>
</template>
