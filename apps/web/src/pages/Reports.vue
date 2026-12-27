<script setup lang="ts">
import { ref, computed } from 'vue'
import { useStore } from '../store'
const s = useStore(),
  month = ref('')
const lines = computed(() =>
  s.workspace.lines.filter((l) => l.quantity && l.ordered.startsWith(month.value || '')),
)
const data = computed(() =>
  s.workspace.models
    .map((m) => {
      const set = lines.value.filter((l) => l.model === m.code)
      return {
        model: m.code,
        count: set.reduce((s, l) => s + l.quantity, 0),
        customers: new Set(set.map((l) => l.customer)).size,
        orders: set.length,
        archived: set.filter((l) => l.archivedAt).length,
        late: set.filter((l) => l.late).length,
        complete: set.filter((l) => l.done === l.total).length,
      }
    })
    .filter((x) => x.count)
    .sort((a, b) => b.count - a.count),
)
const total = computed(() => data.value.reduce((n, r) => n + r.count, 0))
</script>
<template>
  <div class="page-title">
    <h1>统计分析</h1>
    <div class="fill" />
    <el-date-picker v-model="month" type="month" placeholder="全部下单月份" value-format="YYYY-MM" />
  </div>
  <div class="panel grid-panel">
    <div class="tools">
      <h3>型号订购量</h3>
      <span class="sub">按下单日统计有效设备 · 合计 {{ total }} 台</span>
    </div>
    <table class="data">
      <thead>
        <tr>
          <th>产品型号</th>
          <th>订购台数</th>
          <th>台数占比</th>
          <th>客户数</th>
          <th>订单数</th>
          <th>资料已齐</th>
          <th>资料逾期</th>
          <th>已归档</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in data" :key="r.model">
          <td class="code">{{ r.model }}</td>
          <td>{{ r.count }}</td>
          <td>
            <div class="completion">
              <div class="track"><div :style="{ width: (r.count / total) * 100 + '%' }"></div></div>
              {{ ((r.count / total) * 100).toFixed(1) }}%
            </div>
          </td>
          <td>{{ r.customers }}</td>
          <td>{{ r.orders }}</td>
          <td>{{ r.complete }}</td>
          <td>{{ r.late }}</td>
          <td>{{ r.archived }}</td>
        </tr>
      </tbody>
    </table>
    <el-empty v-if="!data.length" description="本月暂无订单" />
  </div>
</template>
