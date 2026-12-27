<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, onBeforeRouteLeave } from 'vue-router'
import { ElMessageBox } from 'element-plus/es/components/message-box/index.mjs'
import { Plus, ArrowUp, ArrowDown, Trash2, CheckCircle2, ListChecks, CircleDot } from 'lucide-vue-next'
import type { RequestOf, Workspace } from '@ea/domain'
import { useStore } from '../store'
import AttributeDialog from '../components/AttributeDialog.vue'
type Rule = Workspace['rules'][number]
type Draft = RequestOf<'publishRule'>
type Field = Draft['fields'][number]
const s = useStore(),
  route = useRoute()
const selected = ref(s.categories.find((r) => r.category === route.query.name) || s.categories[0])
const versions = computed(() => s.workspace.rules.filter((r) => r.category === selected.value.category))
const stages = ['研发', '制造', '测试', '入库'] as const
const stage = ref<(typeof stages)[number]>('制造')
const documents: Draft['docs'] = [
  '说明书',
  '尺寸图',
  '加工图',
  '曲线图',
  '安装示意图',
  '爆炸图',
  '警告图',
  '装配图',
  '设计原图',
]
const warehouse: Draft['warehouse'] = ['裸机净重', '滤材规格与数量', '产品视图']
const tests = ['运行电流', '运行流量', '运行最高压力']
function copy(rule: Rule): Draft {
  const { category, revision, docs, warehouse, fields } = rule
  return {
    category,
    revision,
    docs: [...docs],
    warehouse: [...warehouse],
    fields: fields.map((f) => ({ ...f, options: [...f.options] })),
  }
}
const draft = ref(copy(selected.value))
const editing = ref(false),
  addCategory = ref(false),
  newName = ref(''),
  copyFrom = ref('')
const index = ref<number | null>(null)
const visible = computed(() => draft.value.fields.filter((f) => f.stage === stage.value))
const required = computed(() => visible.value.filter((f) => f.required).length)
const count = (category: string) => s.workspace.models.filter((m) => m.category === category).length
const dirty = computed(
  () => editing.value && JSON.stringify(draft.value) !== JSON.stringify(copy(selected.value)),
)
const info = computed(() =>
  stage.value === '制造'
    ? '标为必填的属性全部录入后，才可进行批次测试。'
    : stage.value === '测试'
      ? '每个有效批次分别实测，测试结论单独记录。'
      : '按订单行记录入库资料，扩展项可单独设置必填。',
)
function select(rule: Rule) {
  selected.value = rule
  draft.value = copy(rule)
  editing.value = false
}
function changeVersion(n: number) {
  select(versions.value.find((r) => r.revision === n)!)
}
function start() {
  newName.value = ''
  copyFrom.value = selected.value.category
  addCategory.value = true
}
function create() {
  const name = newName.value.trim()
  if (!name || s.categories.some((r) => r.category === name)) throw Error('请输入未被使用的类别名称')
  draft.value = copy(s.categories.find((r) => r.category === copyFrom.value)!)
  draft.value.category = name
  draft.value.revision = 0
  editing.value = true
  addCategory.value = false
  stage.value = '制造'
}
async function discard() {
  if (!dirty.value) return true
  return ElMessageBox.confirm('未发布的修改将丢失。确定放弃本次编辑吗？', '放弃编辑', {
    confirmButtonText: '放弃编辑',
    cancelButtonText: '继续编辑',
  }).then(
    () => true,
    () => false,
  )
}
onBeforeRouteLeave(discard)
async function cancel() {
  if (await discard()) select(selected.value)
}
function apply(field: Field) {
  if (index.value === -1) draft.value.fields.push(field)
  else if (index.value !== null) draft.value.fields[index.value] = field
  index.value = null
}
function move(f: Field, other: Field) {
  const arr = draft.value.fields
  const i = arr.indexOf(f),
    j = arr.indexOf(other)
  arr[i] = other
  arr[j] = f
}
async function publish() {
  const x = draft.value
  if (!x.fields.some((f) => f.stage === '制造' && f.required)) throw Error('请至少保留一个制造必填项')
  const title = x.category + ' V' + (x.revision + 1)
  await ElMessageBox.confirm(
    '本次发布仅用于「' + x.category + '」后续受理的订单行，已受理的订单仍沿用原版。',
    '发布 ' + title,
    { confirmButtonText: '确认发布', cancelButtonText: '继续编辑' },
  )
  await s.submit('publishRule', x, title + ' 已发布')
  select(s.categories.find((r) => r.category === x.category)!)
}
</script>
<template>
  <section class="categories">
    <div class="page-title">
      <h1>类别配置</h1>
      <div class="fill" />
      <el-button v-if="!editing" type="primary" @click="start">
        <Plus :size="16" />
        新增类别
      </el-button>
      <template v-else>
        <el-button @click="cancel" :disabled="s.busy">取消编辑</el-button>
        <el-button type="primary" :disabled="!dirty" :loading="s.busy" @click="publish">
          发布 V{{ draft.revision + 1 }}
        </el-button>
      </template>
    </div>
    <div v-if="!editing" class="categories-list" aria-label="产品类别">
      <button
        v-for="r in s.categories"
        :key="r.category"
        :aria-pressed="selected.category === r.category"
        @click="select(r)"
        class="panel"
      >
        <div class="flex">
          <b>{{ r.category }}</b>
          <span class="fill" />
          <CheckCircle2 v-if="selected.category === r.category" :size="18" />
        </div>
        <span class="sub">
          当前 V{{ r.revision }}
          <span v-if="s.staff">　·　{{ count(r.category) }} 个型号</span>
          　·　{{ r.fields.filter((f) => f.stage === '制造').length }} 项制造属性
        </span>
      </button>
    </div>
    <div class="panel config">
      <div class="pad flex config-title">
        <ListChecks class="primary" :size="20" />
        <h2>{{ draft.category }}配置单</h2>
        <template v-if="!editing">
          <el-select
            style="width: 130px"
            aria-label="规则版次"
            :model-value="selected.revision"
            @change="changeVersion"
          >
            <el-option
              v-for="r in versions"
              :key="r.revision"
              :label="'V' + r.revision + (r.current ? ' · 当前版' : ' · 历史版')"
              :value="r.revision"
            />
          </el-select>
          <span class="sub">{{ selected.author }}　{{ selected.date }}</span>
          <div class="fill" />
          <el-button v-if="selected.current" @click="editing = true">编辑配置单</el-button>
          <span class="sub" v-else>历史版只读</span>
        </template>
        <template v-else>
          <span class="badge amber">编辑中 · V{{ draft.revision + 1 }}</span>
          <span class="sub">发布后仅新受理的订单行使用本版</span>
        </template>
      </div>
      <div class="stage-tabs flex">
        <button
          v-for="(label, i) in ['研发资料', '制造配置', '批次测试', '入库资料']"
          :key="label"
          :aria-pressed="stage === stages[i]"
          @click="stage = stages[i]"
        >
          {{ label }}
        </button>
      </div>
      <div v-if="stage === '研发'" class="pad">
        <h3>必备文档</h3>
        <p>勾选的用途计入本单缺项。研发仍可按需补充其他图版。</p>
        <el-checkbox-group v-model="draft.docs" :disabled="!editing" class="checks-group">
          <el-checkbox v-for="name in documents" :key="name" :value="name">{{ name }}</el-checkbox>
        </el-checkbox-group>
      </div>
      <template v-else>
        <div v-if="stage === '入库'" class="pad primary-fields">
          <h3>必填资料</h3>
          <el-checkbox-group v-model="draft.warehouse" :disabled="!editing" class="checks-group">
            <el-checkbox v-for="k in warehouse" :key="k" :value="k">{{ k }}</el-checkbox>
          </el-checkbox-group>
        </div>
        <div v-if="stage === '测试'" class="pad primary-fields">
          <h3>基础实测指标</h3>
          <div class="checks-group">
            <span v-for="k in tests" :key="k" class="flex">
              <CircleDot :size="14" class="primary" />
              {{ k }} · 必填
            </span>
          </div>
        </div>
        <div class="row-info flex">
          <b>{{ stage === '制造' ? '制造属性' : '扩展属性' }} {{ visible.length }} 项</b>
          <span class="sub">必填 {{ required }} 项</span>
          <span class="sub">{{ info }}</span>
          <div class="fill" />
          <el-button v-if="editing" @click="index = -1" type="primary" plain size="small">
            <Plus :size="15" />
            添加属性
          </el-button>
        </div>
        <div class="table-clip">
          <table class="data">
            <thead>
              <tr>
                <th>序号</th>
                <th>属性名称</th>
                <th>类型 / 单位</th>
                <th>填报要求</th>
                <template v-if="stage === '制造'">
                  <th>允许预填</th>
                  <th>销售与售后查询</th>
                </template>
                <th v-if="editing">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(f, i) in visible" :key="f.name">
                <td class="sub">{{ String(i + 1).padStart(2, '0') }}</td>
                <td class="wrap">
                  <b>{{ f.name }}</b>
                </td>
                <td class="wrap">
                  {{ f.kind }}{{ f.unit ? ' / ' + f.unit : '' }}
                  <p v-if="f.options.length">{{ f.options.join('、') }}</p>
                </td>
                <td>
                  <el-checkbox v-if="editing" v-model="f.required" :aria-label="f.name + '必填'">
                    必填
                  </el-checkbox>
                  <span v-else :class="f.required ? 'badge blue' : 'sub'">
                    {{ f.required ? '必填' : '选填' }}
                  </span>
                </td>
                <template v-if="stage === '制造'">
                  <td>
                    <el-checkbox v-if="editing" v-model="f.prefill" :aria-label="f.name + '允许预填'">
                      允许
                    </el-checkbox>
                    <span v-else>{{ f.prefill ? '允许' : '不允许' }}</span>
                  </td>
                  <td class="wrap">
                    {{ f.shared ? (f.part ? '配件 · ' + f.part : '实装参数') : '仅内部' }}
                  </td>
                </template>
                <td v-if="editing">
                  <div class="row-actions flex">
                    <button class="link" @click="index = draft.fields.indexOf(f)">编辑</button>
                    <button :disabled="!i" aria-label="上移" @click="move(f, visible[i - 1])">
                      <ArrowUp :size="15" />
                    </button>
                    <button
                      :disabled="i === visible.length - 1"
                      aria-label="下移"
                      @click="move(f, visible[i + 1])"
                    >
                      <ArrowDown :size="15" />
                    </button>
                    <button
                      aria-label="从配置单移除"
                      @click="draft.fields.splice(draft.fields.indexOf(f), 1)"
                    >
                      <Trash2 :size="15" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <el-empty v-if="!visible.length" description="本版未添加扩展属性" :image-size="60" />
        <AttributeDialog
          v-if="index !== null"
          :fields="draft.fields"
          :index="index"
          :stage="stage"
          @save="apply"
          @close="index = null"
        />
      </template>
    </div>
    <el-dialog v-model="addCategory" title="新增类别" width="460px">
      <el-form label-position="top" @submit.prevent="create">
        <el-form-item label="产品类别" required>
          <el-input v-model="newName" maxlength="30" placeholder="输入新类别名称" />
        </el-form-item>
        <el-form-item label="参考已有配置单">
          <el-select v-model="copyFrom">
            <el-option v-for="r in s.categories" :key="r.category" :value="r.category" />
          </el-select>
        </el-form-item>
        <p>参考类别的字段和规则会带入新类别。发布后各自维护，型号、基线和订单不变。</p>
      </el-form>
      <template #footer>
        <el-button @click="addCategory = false">取消</el-button>
        <el-button type="primary" @click="create">开始配置</el-button>
      </template>
    </el-dialog>
  </section>
</template>
<style scoped>
.categories-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 18px;
}
.categories-list button {
  padding: 18px 22px;
  text-align: left;
  overflow-wrap: anywhere;
}
.categories-list button b {
  font-size: 17px;
}
.categories-list button .flex {
  margin-bottom: 9px;
}
.categories-list button[aria-pressed='true'] {
  border-color: #528aff;
  background: #f1f6ff;
  color: #215bde;
  box-shadow: inset 0 0 0 1px #528aff;
}
.categories-list button:hover {
  border-color: #528aff;
}
.categories-list button .sub {
  color: #60738d;
}
.config {
  overflow: hidden;
}
.config-title {
  padding-bottom: 12px;
}
.config-title h2 {
  overflow-wrap: anywhere;
  max-width: 38%;
  font-size: 18px;
}
.stage-tabs {
  gap: 30px;
  padding: 0 24px;
  border-bottom: 1px solid var(--stroke);
}
.stage-tabs button {
  font-weight: 550;
  line-height: 46px;
  color: #62718b;
}
.stage-tabs button[aria-pressed='true'] {
  box-shadow: inset 0 -3px var(--primary);
  color: var(--primary);
}
.row-info {
  padding: 16px 23px;
  min-height: 60px;
}
.checks-group {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 16px;
}
.primary-fields {
  border-bottom: 1px solid var(--stroke);
}
.data td {
  height: 48px;
}
.row-actions {
  gap: 15px;
}
.row-actions button {
  color: #63718a;
}
.row-actions button:hover,
.row-actions button.link {
  color: var(--primary);
}
.row-actions button:disabled {
  opacity: 0.3;
}
</style>
