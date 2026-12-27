<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ClipboardList,
  Hourglass,
  AlarmClock,
  Archive,
  Plus,
  RefreshCw,
  Search,
  ChevronRight,
  ArrowUpDown,
  Filter,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-vue-next'
import { aggregate, gaps, type Line } from '@ea/domain'
import { useStore } from '../store'
import NewOrder from '../components/NewOrder.vue'
const s = useStore(),
  route = useRoute(),
  router = useRouter()
const todo = route.path === '/todo'
const create = ref(false),
  q = ref(String(route.query.q || '')),
  state = ref('全部订单'),
  kind = ref(''),
  area = ref(''),
  dates = ref<string[]>([]),
  expanded = ref(''),
  sort = ref(0)
const page = ref(1),
  size = ref(10)
const all = computed(() => aggregate(s.workspace.lines))
const work = computed(() =>
  s.workspace.lines.filter((l) => l.quantity && !l.archivedAt && tasks(l).length > 0),
)
const tabs = ['全部订单', '待补充', '已齐备', '已归档', '已撤销']
const kpis = computed(() => {
  const live = all.value.filter((o) => o.quantity)
  const info = [
    { name: '订单总数', key: '全部订单', icon: ClipboardList, color: 'blue', data: all.value },
    {
      name: '资料待补',
      key: '待补充',
      icon: Hourglass,
      color: 'amber',
      data: live.filter((o) => o.state === '待补充'),
    },
    { name: '资料逾期', key: '已逾期', icon: AlarmClock, color: 'red', data: live.filter((o) => o.late) },
    {
      name: '已归档',
      key: '已归档',
      icon: Archive,
      color: 'green',
      data: live.filter((o) => o.state === '已归档'),
    },
  ]
  return info.map((k) => {
    const series = Array.from(
      { length: 12 },
      (_, i) =>
        k.data.filter(
          (o) =>
            Math.floor((Date.parse(s.workspace.today) - Date.parse(o.head.ordered)) / 259200000) === 11 - i,
        ).length,
    )
    return { ...k, bars: series.map((n) => 5 + Math.round((n / Math.max(1, ...series)) * 31)) }
  })
})
const relevant = (l: Line) => {
  const term = q.value.toUpperCase().trim()
  return (
    (!term ||
      [l.customer, l.order, l.model, ...l.devices.map((d) => d.code)].some((v) =>
        v.toUpperCase().includes(term),
      )) &&
    (!kind.value || kind.value === l.kind) &&
    (!dates.value?.length || (l.due && l.due >= dates.value[0] && l.due <= dates.value[1]))
  )
}
const shown = computed(() => {
  const filtered = aggregate(s.workspace.lines.filter(relevant)).filter(
    (o) => state.value === '全部订单' || (state.value === '已逾期' ? o.late : o.state === state.value),
  )
  if (sort.value)
    filtered.sort((a, b) => (a.head.due || '9999').localeCompare(b.head.due || '9999') * sort.value)
  return filtered
})
const tasks = s.tasks
const jobs = computed(() =>
  work.value.filter((l) => relevant(l) && tasks(l).some((t) => t.startsWith(area.value))),
)
watch([q, kind, state, dates, sort, size, area], () => {
  page.value = 1
  expanded.value = ''
})
const count = computed(() => (todo ? jobs.value.length : shown.value.length))
watch(count, (n) => (page.value = Math.max(1, Math.min(page.value, Math.ceil(n / size.value)))))
const slice = <T,>(a: T[]) => a.slice((page.value - 1) * size.value, page.value * size.value)
function reset() {
  q.value = ''
  kind.value = ''
  state.value = '全部订单'
  area.value = ''
  dates.value = []
  sort.value = 0
}
function go(l: Line) {
  router.push('/line/' + l.id)
}
</script>
<template>
  <div class="page-title">
    <h1>{{ todo ? '待办事项' : '订单总览' }}</h1>
    <div class="fill" />
    <el-button :loading="s.loading" @click="s.load">
      <RefreshCw v-if="!s.loading" :size="15" />
      刷新
    </el-button>
    <el-button v-if="s.can('orders')" type="primary" @click="create = true">
      <Plus :size="17" />
      新建订单
    </el-button>
  </div>
  <section v-if="!todo" class="kpis">
    <button
      v-for="k in kpis"
      :key="k.name"
      class="kpi panel"
      :class="[k.color, { chosen: state === k.key && state !== '全部订单' }]"
      @click="state = k.key"
    >
      <i><component :is="k.icon" :size="22" /></i>
      <div>
        <div class="kpi-name">{{ k.name }}</div>
        <strong>{{ k.data.length }}</strong>
        <span>单</span>
      </div>
      <div class="bars" title="近 36 天订单分布，每列代表 3 天">
        <em v-for="(v, i) in k.bars" :key="i" :style="{ height: v + 'px', opacity: 0.23 + v / 67 }"></em>
      </div>
    </button>
  </section>
  <section class="panel grid-panel">
    <div class="tabs" v-if="!todo">
      <button
        v-for="t in tabs.filter((t) => t !== '已撤销' || all.some((o) => !o.quantity))"
        :class="{ active: state === t }"
        @click="state = t"
        :key="t"
      >
        {{ t }}
      </button>
      <div class="fill" />
      <button
        class="overdue-btn"
        :class="{ redtext: state === '已逾期' }"
        @click="state = state === '已逾期' ? '全部订单' : '已逾期'"
      >
        <Filter :size="14" />
        {{ state === '已逾期' ? '取消逾期筛选' : '仅看逾期' }}
      </button>
    </div>
    <div v-else class="tabs">
      <button
        v-for="a in ['', '研发', '制造', '测试', '入库', '贴码', '归档']"
        :key="a"
        :class="{ active: a === area }"
        @click="area = a"
      >
        {{ a || '全部待办' }}
      </button>
    </div>
    <div class="tools">
      <el-input
        v-model="q"
        clearable
        class="wide-search"
        placeholder="搜索订单号、客户、型号或设备码"
        :prefix-icon="Search"
      />
      <el-select v-model="kind" clearable placeholder="全部分类" style="width: 132px">
        <el-option value="标准" />
        <el-option value="非标" />
      </el-select>
      <el-date-picker
        type="daterange"
        v-model="dates"
        value-format="YYYY-MM-DD"
        range-separator="至"
        start-placeholder="计划发货日"
        end-placeholder="结束日期"
        unlink-panels
      />
      <el-button text @click="reset">
        <RotateCcw :size="14" />
        重置
      </el-button>
    </div>
    <div class="table-clip" v-loading="s.loading">
      <table v-if="!todo" class="data orders">
        <thead>
          <tr>
            <th>订单编号</th>
            <th>客户名称</th>
            <th>产品型号</th>
            <th>台数</th>
            <th>
              <button class="sort" @click="sort = sort === 0 ? 1 : sort === 1 ? -1 : 0">
                计划发货日
                <ArrowUpDown :size="13" :class="{ primary: sort }" />
              </button>
            </th>
            <th>资料进度</th>
            <th>状态</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody v-for="o in slice(shown)" :key="o.head.orderId">
          <tr @click="go(o.head)" class="click-row">
            <td>
              <button class="code">{{ o.head.order }}</button>
            </td>
            <td class="customer" :title="o.head.customer">{{ o.head.customer }}</td>
            <td>
              <div class="model-name">
                <span :title="o.head.model">{{ o.head.model }}</span>
                <button
                  v-if="o.lines.length > 1"
                  class="more-models"
                  @click.stop="expanded = expanded === o.head.orderId ? '' : o.head.orderId"
                >
                  +{{ o.lines.length - 1 }}
                  <component :is="expanded === o.head.orderId ? ChevronUp : ChevronDown" :size="11" />
                </button>
                <small v-else-if="o.head.kind === '非标'" class="nonstd">非标</small>
              </div>
            </td>
            <td>{{ o.quantity }}</td>
            <td :class="{ redtext: o.late }">{{ o.head.due || '—' }}</td>
            <td>
              <el-tooltip placement="top" :show-after="230">
                <template #content>
                  <div v-for="l in o.lines" :key="l.id" class="tip">
                    {{ l.model }}　{{ gaps(l).join(' / ') || '资料已齐' }}
                  </div>
                </template>
                <div class="completion">
                  <div class="track">
                    <div
                      :class="{ complete: o.done === o.total }"
                      :style="{ width: (o.total ? (o.done / o.total) * 100 : 0) + '%' }"
                    />
                  </div>
                  {{ o.total ? o.done + '/' + o.total : '—' }}
                </div>
              </el-tooltip>
            </td>
            <td>
              <span
                :class="[
                  'badge',
                  o.late
                    ? 'red'
                    : o.state === '已齐备'
                      ? 'green'
                      : o.state === '待补充'
                        ? 'amber'
                        : o.state === '已撤销'
                          ? 'gray'
                          : 'blue',
                ]"
              >
                {{ o.late ? '已逾期' : o.state }}
              </span>
            </td>
            <td>
              <button class="link">
                详情
                <ChevronRight :size="14" />
              </button>
            </td>
          </tr>
          <template v-if="expanded === o.head.orderId">
            <tr class="subrow click-row" v-for="l in o.lines" :key="l.id" @click="go(l)">
              <td colspan="2">明细 {{ l.seq }} · {{ l.kind }}</td>
              <td>{{ l.model }}</td>
              <td>{{ l.quantity }}</td>
              <td colspan="2">
                {{
                  l.progress
                    .filter((p) => p.missing.length)
                    .map((p) => p.name)
                    .join('、') || '全部已齐'
                }}
              </td>
              <td>{{ l.archivedAt ? '已归档' : '未归档' }}</td>
              <td><button class="link">查看</button></td>
            </tr>
          </template>
        </tbody>
      </table>
      <table v-else class="data">
        <thead>
          <tr>
            <th>订单编号</th>
            <th>客户 / 型号</th>
            <th>计划发货日</th>
            <th>待办内容</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in slice(jobs)" :key="l.id" class="click-row" @click="go(l)">
            <td class="code">{{ l.order }}</td>
            <td>
              {{ l.customer }}
              <p>{{ l.model }} · {{ l.quantity }} 台</p>
            </td>
            <td :class="{ redtext: l.late }">{{ l.due || '—' }}</td>
            <td class="wrap">
              <p v-for="task in tasks(l).filter((t) => t.startsWith(area))" :key="task">{{ task }}</p>
            </td>
            <td><button class="link">查看详情</button></td>
          </tr>
        </tbody>
      </table>
      <el-empty v-if="!count" description="没有匹配的记录">
        <el-button @click="reset">清除筛选</el-button>
      </el-empty>
    </div>
    <footer class="pager">
      <span>共 {{ count }} 条</span>
      <el-pagination
        background
        layout="sizes, prev, pager, next, jumper"
        :total="count"
        v-model:page-size="size"
        v-model:current-page="page"
        :page-sizes="[10, 20, 50, 100]"
      />
    </footer>
  </section>
  <NewOrder v-if="create" v-model="create" />
</template>
