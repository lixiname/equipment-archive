<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Search,
  ScanLine,
  Files,
  ArrowUpRight,
  Boxes,
  RotateCcw,
  ChevronRight,
  ClipboardList,
} from 'lucide-vue-next'
import { useStore } from '../store'
import { searchLines, groupHits, type Scope, type Hit, type Unit } from '../features/panorama'
import DocsList from '../components/DocsList.vue'
import PartSheet from '../components/PartSheet.vue'

const route = useRoute(),
  router = useRouter(),
  s = useStore()
const q = ref(''),
  scope = ref<Scope>('综合查询'),
  status = ref(''),
  customers = ref(false)
const canRead = computed(() => s.can('salesDocs') || s.can('tech'))
const partsView = ref(false)
const byDevice = computed(() => !canRead.value || partsView.value)
const selectedLine = ref(''),
  selectedDevice = ref('')
const hits = computed(() => searchLines(s.workspace.lines, q.value, scope.value))
const groups = computed(() => groupHits(hits.value))
const units = computed(() =>
  hits.value
    .flatMap((hit) => hit.devices.map((device) => ({ hit, device })))
    .filter(({ device }) => !status.value || (status.value === '有效' ? !device.voided : device.voided)),
)
const unit = computed(
  () =>
    units.value.find((r) => r.device.id === selectedDevice.value) ||
    units.value.find((r) => r.hit.line.id === selectedLine.value && !r.device.voided) ||
    units.value.find((r) => r.hit.line.id === selectedLine.value) ||
    units.value[0],
)
const hit = computed(() =>
  byDevice.value
    ? unit.value?.hit
    : hits.value.find((r) => r.line.id === selectedLine.value) || hits.value[0],
)
const line = computed(() => hit.value?.line)
const currentOrder = computed(() => groups.value.orders.find((o) => o.id === line.value?.orderId))
const client = computed(() => groups.value.customers.find((c) => c.name === line.value?.customer.trim()))
const documents = computed(() => {
  const docs = line.value?.docs || []
  return s.can('salesDocs') ? docs.filter((d) => d.visibility === '销售可查') : docs
})
const size = 7
const linesList = computed(() =>
  byDevice.value
    ? units.value.map(({ hit, device }) => ({
        key: device.id,
        hit,
        device,
        main: device.code,
        sub: hit.line.model + ' · ' + hit.line.customer,
        meta: device.voided ? '已失效' : '',
        chosen: device.id === unit.value?.device.id,
      }))
    : customers.value
      ? groups.value.customers.map((c) => ({
          key: c.name,
          hit: c.orders[0].hits[0],
          device: undefined,
          main: c.name,
          sub: c.orders.length + ' 笔订单 · ' + c.quantity + ' 台设备',
          meta: '',
          chosen: c.name === client.value?.name,
        }))
      : groups.value.orders.map((o) => ({
          key: o.id,
          hit: o.hits[0],
          device: undefined,
          main: o.head.order,
          sub: o.head.customer,
          meta: o.hits.map((h) => h.line.model).join(' / '),
          chosen: o.id === currentOrder.value?.id,
        })),
)
const page = computed(
  () =>
    Math.floor(
      Math.max(
        0,
        linesList.value.findIndex((r) => r.chosen),
      ) / size,
    ) + 1,
)
const visible = computed(() => linesList.value.slice((page.value - 1) * size, page.value * size))
function pick(h: Hit, d?: Unit) {
  selectedLine.value = h.line.id
  selectedDevice.value = d?.id || ''
}
function turn(n: number) {
  const item = linesList.value[(n - 1) * size]
  if (item) pick(item.hit, item.device)
}
function changeOrder(id: string) {
  const o = groups.value.orders.find((x) => x.id === id)
  if (o) pick(o.hits[0])
}
function toggle(parts: boolean, device?: Unit) {
  const active = hit.value
  const target = device || unit.value?.device
  status.value = ''
  if (active) pick(active, target)
  partsView.value = parts
}
function reset() {
  scope.value = '综合查询'
  q.value = ''
  status.value = ''
  customers.value = false
  selectedLine.value = selectedDevice.value = ''
  if (route.query.q) router.replace({ path: '/devices' })
}
watch(
  [q, scope, status],
  () => {
    selectedLine.value = selectedDevice.value = ''
  },
  { flush: 'sync' },
)
watch(
  () => route.fullPath,
  () => {
    if (route.path !== '/devices' || !route.query.q) return
    q.value = String(route.query.q)
    scope.value = '综合查询'
    status.value = ''
    partsView.value = route.query.view === 'parts' || /^EQ[-_]/i.test(q.value)
  },
  { immediate: true },
)
</script>
<template>
  <section class="panorama">
    <div class="page-title">
      <h1>设备全景查询</h1>
      <span v-if="!canRead" class="sub">按设备码查出厂配件与测试依据</span>
      <div class="fill" />
      <div class="modes" v-if="canRead" aria-label="查询视角">
        <button :aria-pressed="!byDevice" @click="toggle(false)">
          <Files :size="16" />
          订单资料
        </button>
        <button :aria-pressed="byDevice" @click="toggle(true)">
          <ScanLine :size="16" />
          单机配件
        </button>
      </div>
    </div>
    <div class="panel lookup">
      <el-select style="width: 136px" v-model="scope" aria-label="查询范围">
        <el-option
          v-for="name in ['综合查询', '客户名称', '订单编号', '产品型号', '设备码']"
          :key="name"
          :value="name"
        />
      </el-select>
      <el-input
        v-model="q"
        :prefix-icon="Search"
        aria-label="档案关键词"
        clearable
        :placeholder="
          byDevice ? '扫描设备码，或搜索订单、客户、型号' : '搜索客户、订单编号、产品型号或设备码'
        "
      />
      <el-select v-if="byDevice" v-model="status" clearable placeholder="全部设备" style="width: 135px">
        <el-option value="有效" />
        <el-option value="已失效" />
      </el-select>
      <el-button text @click="reset">
        <RotateCcw :size="15" />
        重置
      </el-button>
      <div class="fill" />
      <span class="sub">
        {{
          byDevice
            ? '共 ' + units.length + ' 台设备'
            : groups.orders.length + ' 笔订单 · ' + hits.length + ' 条明细'
        }}
      </span>
    </div>
    <div v-if="line && currentOrder && hit && client" class="split">
      <div class="panel results">
        <div v-if="!byDevice" class="list-tabs">
          <button :aria-pressed="!customers" @click="customers = false">订单列表</button>
          <button :aria-pressed="customers" @click="customers = true">客户目录</button>
        </div>
        <div v-else class="list-label">设备列表</div>
        <div class="result-list">
          <button
            v-for="r in visible"
            :key="r.key"
            :aria-pressed="r.chosen"
            :class="{ selected: r.chosen }"
            @click="pick(r.hit, r.device)"
          >
            <div class="result-line">
              <b>{{ r.main }}</b>
              <ChevronRight v-if="r.chosen" :size="15" />
            </div>
            <p>{{ r.sub }}</p>
            <span v-if="r.meta" class="meta" :class="{ redtext: r.device?.voided }" :title="r.meta">
              {{ r.meta }}
            </span>
          </button>
          <el-pagination
            v-if="linesList.length > size"
            small
            layout="prev, pager, next"
            :pager-count="5"
            :total="linesList.length"
            :page-size="size"
            :current-page="page"
            @update:current-page="turn"
          />
        </div>
      </div>
      <PartSheet v-if="byDevice && unit" :line="line" :device="unit.device" />
      <div class="order-reader" v-else>
        <div class="panel pad order-context">
          <div class="flex">
            <h2>{{ line.customer }}</h2>
            <div class="fill" />
            <router-link v-if="s.staff" class="link" :to="'/line/' + line.id">
              订单详情
              <ArrowUpRight :size="15" />
            </router-link>
          </div>
          <div class="order-pick flex">
            <ClipboardList :size="17" />
            <el-select
              v-if="client.orders.length > 1"
              :model-value="line.orderId"
              @change="changeOrder"
              style="width: 195px"
              aria-label="切换该客户订单"
            >
              <el-option v-for="o in client.orders" :key="o.id" :value="o.id" :label="o.head.order" />
            </el-select>
            <strong v-else>{{ line.order }}</strong>
            <span class="sub">下单 {{ line.ordered }}</span>
          </div>
          <div class="model-switch">
            <button
              v-for="m in currentOrder.hits"
              :key="m.line.id"
              :aria-pressed="m.line.id === line.id"
              @click="pick(m)"
            >
              <Boxes :size="18" />
              <b>{{ m.line.model }}</b>
              <span>{{ m.line.quantity ? m.line.quantity + ' 台' : '已撤销' }}</span>
            </button>
          </div>
        </div>
        <section class="panel pad dossier">
          <div class="flex">
            <h3>本单技术资料</h3>
            <span class="sub">{{ line.model }} · {{ documents.length }} 份</span>
            <div class="fill" />
            <span class="badge" :class="line.archivedAt ? 'blue' : 'gray'">
              {{ line.archivedAt ? '已归档' : '未归档' }}
            </span>
          </div>
          <DocsList v-if="documents.length" :docs="documents" />
          <p v-else class="notice warn">本单该型号暂无获准查阅的文件，请联系研发部核对本单版次。</p>
          <p v-if="documents.length" class="sub">仅列出该订单行选用的版次。对客提供前，请核实外发权限。</p>
        </section>
        <section class="panel pad related">
          <div class="flex">
            <h3>关联设备</h3>
            <span class="sub">选择设备码查看出厂配件</span>
          </div>
          <div class="codes">
            <button v-for="d in hit.devices" :key="d.id" @click="toggle(true, d)">
              {{ d.code }}
              <span v-if="d.voided">· 已失效</span>
            </button>
          </div>
        </section>
      </div>
    </div>
    <div v-else class="panel">
      <el-empty :description="byDevice ? '未找到匹配的设备' : '未找到匹配的订单'">
        <el-button @click="reset">清除筛选</el-button>
      </el-empty>
    </div>
  </section>
</template>
<style scoped>
.modes,
.list-tabs,
.model-switch,
.codes,
.result-line {
  display: flex;
  align-items: center;
}
.modes {
  border: 1px solid #dfe6f2;
  border-radius: 9px;
  padding: 3px;
  background: white;
  gap: 3px;
}
.modes button {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 32px;
  border-radius: 6px;
  padding: 0 16px;
  font-weight: 550;
  font-size: 13px;
  color: #516581;
}
.modes [aria-pressed='true'] {
  color: white;
  background: var(--primary);
}
.list-tabs,
.list-label {
  padding: 0 18px;
  gap: 24px;
  border-bottom: 1px solid var(--stroke);
  font-weight: 550;
}
.list-label,
.list-tabs button {
  line-height: 48px;
}
.list-tabs button {
  color: var(--muted);
}
.list-tabs button[aria-pressed='true'] {
  color: var(--primary);
  box-shadow: inset 0 -2px var(--primary);
}
.result-line {
  justify-content: space-between;
}
.result-line b,
.order-context h2 {
  overflow-wrap: anywhere;
}
.result-list p,
.meta {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.meta {
  font-size: 12px;
  color: #60738d;
  margin-top: 3px;
}
.result-list .selected .meta {
  color: #436dbf;
}
.order-reader {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}
.order-pick {
  margin: 12px 0 17px;
  color: #52637d;
}
.model-switch,
.codes {
  flex-wrap: wrap;
  gap: 9px;
  max-height: 180px;
  overflow: auto;
}
.model-switch button {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 15px;
  border: 1px solid #dee5ee;
  border-radius: 8px;
  color: #48607c;
  overflow-wrap: anywhere;
}
.model-switch button span {
  font-size: 12px;
  white-space: nowrap;
}
.model-switch button[aria-pressed='true'] {
  background: #f0f5ff;
  color: #215bde;
  border-color: #528aff;
}
.model-switch button:hover,
.codes button:hover {
  border-color: var(--primary);
  color: var(--primary);
}
.order-reader .dossier h3 {
  margin: 0;
  padding: 0;
  border: none;
}
.order-reader .sub {
  overflow-wrap: anywhere;
}
.codes {
  margin-top: 16px;
}
.codes button {
  padding: 7px 10px;
  background: #f8faff;
  color: #325da2;
  font-size: 13px;
  border: 1px solid #dfe8f5;
  border-radius: 6px;
}
.codes button span {
  color: #b44545;
}
</style>
