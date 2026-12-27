<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessageBox } from 'element-plus/es/components/message-box/index.mjs'
import {
  ArrowLeft,
  Archive,
  LockOpen,
  Settings2,
  RefreshCw,
  Check,
  Clock,
  Paperclip,
} from 'lucide-vue-next'
import { api, lineKey, fileUrl, pad, type ResponseOf } from '@ea/domain'
import { useStore } from '../store'
import Technical from '../components/Technical.vue'
import Manufacture from '../components/Manufacture.vue'
import Testing from '../components/Testing.vue'
import Labels from '../components/Labels.vue'
import Warehouse from '../components/Warehouse.vue'
const s = useStore(),
  router = useRouter(),
  route = useRoute()
const line = computed(() => s.workspace.lines.find((l) => l.id === route.params.id))
const siblings = computed(() => s.workspace.lines.filter((l) => l.orderId === line.value?.orderId))
const tab = ref('概览'),
  adjust = ref(false),
  mode = ref('增订'),
  amount = ref(1),
  reason = ref(''),
  cancel = ref<string[]>([])
const amendment = ref<{
  kind: '标准' | '非标'
  requirement: string
  customer: string
  due: string | null
}>()
function edit() {
  const l = line.value!
  amendment.value = { kind: l.kind, requirement: l.requirement, customer: l.customer, due: l.due }
}
async function amend() {
  const x = amendment.value!,
    l = line.value!
  if (!x.customer.trim()) throw Error('请填写客户名称')
  const shared =
    x.customer !== l.customer || x.due !== l.due
      ? { customer: x.customer, due: x.due, siblings: siblings.value.map(lineKey) }
      : undefined
  await s.submit(
    'amend',
    { ...lineKey(l), kind: x.kind, requirement: x.requirement, shared },
    '订购信息已更新',
  )
  amendment.value = undefined
}
const history = ref<ResponseOf<'history'>>([])
watch(
  line,
  async (v) => {
    if (v) history.value = await api('history', { lineId: v.id })
  },
  { immediate: true },
)
const baseTabs = ['研发资料', '生产制造', '批次测试', '入库资料']
const tabs = ['概览', ...baseTabs, '设备贴码', '操作记录'].filter((t) => t !== '研发资料' || s.can('tech'))
async function archive() {
  const l = line.value!
  if (l.archivedAt) {
    const { value } = await ElMessageBox.prompt(
      '解锁后各岗位可以按原权限更正资料，完成后需要重新归档。',
      '解锁 ' + l.model,
      { inputPlaceholder: '更正原因（可选）', confirmButtonText: '确认解锁' },
    )
    await s.submit('unlock', { ...lineKey(l), reason: value || '' }, '本行已解锁')
  } else {
    await ElMessageBox.confirm(
      '仅归档本行 ' + l.model + ' 的出厂资料。归档后需研发部解锁才能修改。',
      '确认归档',
      { confirmButtonText: '确认归档' },
    )
    await s.submit('archive', lineKey(l), '本行已归档')
  }
}
async function change() {
  const l = line.value!
  await s.submit(
    'quantity',
    {
      ...lineKey(l),
      add: mode.value === '增订' ? amount.value : 0,
      cancel: mode.value === '增订' ? [] : cancel.value,
      reason: reason.value,
    },
    '数量已更新',
  )
  adjust.value = false
  reason.value = ''
  cancel.value = []
  amount.value = 1
}
</script>
<template>
  <template v-if="line">
    <div class="page-title">
      <button class="icon-btn" @click="router.push('/orders')" title="返回订单总览">
        <ArrowLeft :size="20" />
      </button>
      <h1>{{ line.order }}</h1>
      <span class="sub">{{ line.customer }}</span>
      <div class="fill" />
      <el-button :loading="s.loading" @click="s.load">
        <RefreshCw :size="15" />
        刷新
      </el-button>
      <el-button v-if="s.can('orders') && !line.archivedAt && line.quantity" @click="edit">
        修改要求
      </el-button>
      <el-button v-if="s.can('orders') && !line.archivedAt" @click="adjust = true">
        <Settings2 :size="15" />
        调整数量
      </el-button>
      <el-button v-if="line.archivedAt && s.can('unlock')" @click="archive">
        <LockOpen :size="15" />
        解锁本行
      </el-button>
      <el-tooltip
        v-else-if="s.can('archive')"
        :disabled="line.done === line.total && !!line.quantity"
        content="本行有效且适用资料全部齐备后才能归档"
      >
        <span>
          <el-button type="primary" :disabled="line.done !== line.total || !line.quantity" @click="archive">
            <Archive :size="15" />
            确认归档
          </el-button>
        </span>
      </el-tooltip>
    </div>
    <div class="line-switch" v-if="siblings.length > 1">
      <router-link
        v-for="x in siblings"
        :key="x.id"
        :to="'/line/' + x.id"
        :class="{ on: line.id === x.id }"
      >
        {{ pad(x.seq) }}　{{ x.model }} · {{ x.quantity }} 台
      </router-link>
    </div>
    <div class="panel pad">
      <div class="flex">
        <h2>{{ line.model }}</h2>
        <span class="tag">{{ line.category }} · V{{ line.rule }}</span>
        <span class="tag">{{ line.kind }}</span>
        <div class="fill" />
        <span
          v-if="line.quantity"
          class="badge"
          :class="line.done === line.total ? 'green' : line.late ? 'red' : 'amber'"
        >
          {{ line.done === line.total ? '已齐备' : line.late ? '已逾期' : '待补充' }}　{{ line.done }}/{{
            line.total
          }}
        </span>
        <span class="badge" :class="line.archivedAt ? 'blue' : 'gray'">
          {{ line.archivedAt ? '已归档' : line.quantity ? '未归档' : '已撤销' }}
        </span>
      </div>
      <div class="spec-grid">
        <div>
          本行台数
          <b>{{ line.quantity }} 台</b>
        </div>
        <div>
          订单日期
          <b>{{ line.ordered }}</b>
        </div>
        <div>
          计划发货日
          <b>{{ line.due || '未填写' }}</b>
        </div>
        <div>
          {{ line.archivedAt ? '归档记录' : '最后更新' }}
          <b>{{ line.archivedBy }} {{ line.archivedAt || line.updatedAt }}</b>
        </div>
      </div>
      <div class="flex muted">
        客户要求　{{ line.requirement || '—' }}
        <a
          class="link"
          target="_blank"
          rel="noopener"
          v-for="file in line.evidence"
          :key="file.id"
          :href="fileUrl(file.id)"
        >
          <Paperclip :size="14" />
          {{ file.name }}
        </a>
      </div>
    </div>
    <section class="panel detail-panel">
      <div class="tabs">
        <button v-for="t in tabs" :key="t" :class="{ active: tab === t }" @click="tab = t">{{ t }}</button>
      </div>
      <div class="pad" :key="line.id + ':' + line.version">
        <template v-if="tab === '概览'">
          <h3 class="block-head">资料齐备情况</h3>
          <div class="stage-cards">
            <button
              v-for="(p, i) in line.progress"
              :key="p.name"
              :disabled="!tabs.includes(baseTabs[i])"
              @click="tab = baseTabs[i]"
            >
              <div class="flex">
                <b>{{ baseTabs[i] }}</b>
                <div class="fill" />
                <span :class="['badge', p.missing.length ? 'amber' : 'green']">
                  {{ p.total - p.missing.length }} / {{ p.total }}
                </span>
              </div>
              <p v-if="p.missing.length">缺 {{ p.missing.join('、') }}</p>
              <p v-else class="ok">
                <Check :size="15" />
                已齐备
              </p>
            </button>
          </div>
          <div class="grid two">
            <div>
              <h3 class="block-head">测试与贴码</h3>
              <table class="data">
                <thead>
                  <tr>
                    <th>批次</th>
                    <th>设备数量</th>
                    <th>测试结论</th>
                    <th>核验通过</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="b in line.batches" :key="b.id">
                    <td>B{{ pad(b.seq) }}</td>
                    <td>{{ line.devices.filter((d) => d.batchId === b.id && !d.voided).length }}</td>
                    <td>{{ b.result ? (b.result.passed ? '合格' : '不合格') : '待测试' }}</td>
                    <td>
                      {{
                        line.devices.filter((d) => !d.voided && d.batchId === b.id && d.check === '通过')
                          .length
                      }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div>
              <div class="flex block-head">
                <h3>最近动态</h3>
                <div class="fill" />
                <button class="link" @click="tab = '操作记录'">查看全部</button>
              </div>
              <div class="event" v-for="(e, i) in history.slice(0, 5)" :key="i">
                <Clock :size="15" />
                {{ e.action }}
                <div class="fill" />
                <span>{{ e.actor }}　{{ e.time }}</span>
              </div>
            </div>
          </div>
        </template>
        <Technical v-else-if="tab === '研发资料'" :l="line" />
        <Manufacture v-else-if="tab === '生产制造'" :l="line" />
        <Testing v-else-if="tab === '批次测试'" :l="line" />
        <Warehouse v-else-if="tab === '入库资料'" :l="line" />
        <Labels v-else-if="tab === '设备贴码'" :l="line" />
        <table class="data" v-else>
          <thead>
            <tr>
              <th>时间</th>
              <th>操作人</th>
              <th>操作</th>
              <th>记录</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(e, i) in history" :key="i">
              <td>{{ e.time }}</td>
              <td>{{ e.actor }}</td>
              <td>{{ e.action }}</td>
              <td class="wrap">{{ e.description }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <el-dialog title="修改订购要求" width="590px" :model-value="!!amendment" @close="amendment = undefined">
      <el-form v-if="amendment" label-position="top">
        <p class="notice">
          {{
            siblings.some((l) => l.archivedAt)
              ? '本单已有归档行，整单客户和发货计划受保护。'
              : '客户和计划发货日由整单共用，其余项目仅修改当前行。'
          }}
        </p>
        <div class="grid two">
          <el-form-item label="客户名称">
            <el-input :disabled="siblings.some((l) => !!l.archivedAt)" v-model="amendment.customer" />
          </el-form-item>
          <el-form-item label="计划发货日">
            <el-date-picker
              :disabled="siblings.some((l) => !!l.archivedAt)"
              value-format="YYYY-MM-DD"
              v-model="amendment.due"
            />
          </el-form-item>
        </div>
        <el-form-item :label="line.model + ' · 分类'">
          <el-radio-group v-model="amendment.kind">
            <el-radio value="标准">标准</el-radio>
            <el-radio value="非标">非标</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="本行客户要求">
          <el-input
            type="textarea"
            :rows="4"
            v-model="amendment.requirement"
            maxlength="800"
            show-word-limit
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="amendment = undefined">取消</el-button>
        <el-button type="primary" :loading="s.busy" @click="amend">保存修改</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="adjust" width="570px" title="调整设备数量">
      <el-radio-group v-model="mode">
        <el-radio-button value="增订" />
        <el-radio-button value="减量 / 撤销" />
      </el-radio-group>
      <div class="inset" v-if="mode === '增订'">
        新增台数　
        <el-input-number v-model="amount" :min="1" :precision="0" />
      </div>
      <template v-else>
        <p class="notice warn">请核实实物，移除已贴标签。失效码永久保留，不再分配。</p>
        <el-checkbox-group class="checks" v-model="cancel">
          <el-checkbox v-for="d in line.devices.filter((d) => !d.voided)" :value="d.id" :key="d.id">
            {{ d.code }} {{ d.check || '' }}
          </el-checkbox>
        </el-checkbox-group>
      </template>
      <el-input v-model="reason" placeholder="调整原因（必填）" />
      <template #footer>
        <el-button @click="adjust = false">取消</el-button>
        <el-button
          type="primary"
          :disabled="!reason.trim() || (mode !== '增订' && !cancel.length)"
          :loading="s.busy"
          @click="change"
        >
          确认调整
        </el-button>
      </template>
    </el-dialog>
  </template>
  <el-empty v-else description="订单行不存在或无权访问" />
</template>
