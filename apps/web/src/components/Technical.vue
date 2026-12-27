<script setup lang="ts">
import { ref, reactive, computed } from 'vue'
import { ElMessageBox } from 'element-plus/es/components/message-box/index.mjs'
import { FilePlus, History, Layers3 } from 'lucide-vue-next'
import { lineKey, type Line } from '@ea/domain'
import { useStore } from '../store'
import DocsList from './DocsList.vue'
import Publisher from './Publisher.vue'
const { l } = defineProps<{ l: Line }>()
const s = useStore(),
  editor = ref(false),
  publish = ref(false),
  source = ref(''),
  base = ref('')
const selected = reactive<Record<string, string>>(Object.fromEntries(l.docs.map((d) => [d.purpose, d.id])))
const uses = computed(() => s.ruleFor(l).docs)
const others = computed(() =>
  s.workspace.lines.filter((x) => x.model === l.model && x.id !== l.id && x.quantity && x.docs.length),
)
const bases = computed(() => s.workspace.baselines.filter((x) => x.model === l.model))
const start = computed(() => bases.value.find((b) => b.id === l.origin))
const library = computed(() => s.workspace.catalog.filter((d) => d.models.includes(l.model)))
const candidates = computed(() => library.value.filter((d) => Object.values(selected).includes(d.id)))
const purposes = computed(() => [...new Set([...uses.value, ...library.value.map((d) => d.purpose)])])
function reuse() {
  const found = others.value.find((x) => x.id === source.value)
  if (found) {
    for (const k of Object.keys(selected)) delete selected[k]
    for (const d of found.docs) selected[d.purpose] = d.id
  }
}
async function save() {
  await s.submit('docs', { ...lineKey(l), documents: candidates.value.map((v) => v.id) }, '已确认本单图版')
  editor.value = false
}
async function apply() {
  await ElMessageBox.confirm('将引用本版全部图版并记录起始版本。制造参数需由生产核实。', '选用整套基线')
  await s.submit('useBaseline', { ...lineKey(l), baselineId: base.value }, '起始版本已记录')
}
async function approve() {
  const { value } = await ElMessageBox.prompt(
    '提炼当前实际参数和图版。同名方案会在原编号下新增一版。',
    '提炼并批准配置基线',
    { inputPlaceholder: '方案名称', inputPattern: /\S/, confirmButtonText: '批准发布' },
  )
  await s.submit('baseline', { ...lineKey(l), name: value }, '配置基线已发布')
}
</script>
<template>
  <div class="flex block-head">
    <h3>本次技术资料</h3>
    <span class="sub">{{ l.docs.length }} 份</span>
    <div class="fill" />
    <el-button
      v-if="!l.progress[0].missing.length && !l.progress[1].missing.length && l.quantity"
      @click="approve"
    >
      <Layers3 :size="15" />
      提炼基线
    </el-button>
    <el-button v-if="!l.archivedAt && l.quantity" type="primary" @click="editor = !editor">
      {{ editor ? '收起编辑' : '选用 / 补充资料' }}
    </el-button>
  </div>
  <div v-if="start" class="notice">起始基线　{{ start.name }} · V{{ start.rev }}</div>
  <template v-if="editor">
    <div class="notice flex">
      <History :size="17" />
      历史复用
      <el-select
        v-model="source"
        clearable
        filterable
        placeholder="选择同型号历史订单"
        style="width: 324px"
      >
        <el-option
          v-for="o in others"
          :key="o.id"
          :value="o.id"
          :label="o.order + ' · ' + o.customer + ' · ' + o.docs.length + ' 份'"
        />
      </el-select>
      <el-button :disabled="!source" @click="reuse">整套预填图版</el-button>
      <div class="fill" />
      <el-button @click="publish = true">
        <FilePlus :size="15" />
        上传新版
      </el-button>
    </div>
    <div
      v-if="!l.origin && !l.docs.length && !Object.keys(l.spec).length && bases.length"
      class="flex inset"
    >
      已批准基线
      <el-select v-model="base" placeholder="可选，整套使用时记录来源" style="width: 300px">
        <el-option v-for="b in bases" :key="b.id" :label="b.name + ' · V' + b.rev" :value="b.id" />
      </el-select>
      <el-button :disabled="!base" @click="apply">选用整套基线</el-button>
    </div>
    <el-form label-position="top" class="grid three">
      <el-form-item v-for="p in purposes" :label="p" :key="p" :required="uses.includes(p)">
        <el-select v-model="selected[p]" clearable filterable placeholder="选择适用版本">
          <el-option
            v-for="d in library.filter((d) => d.purpose === p)"
            :key="d.id"
            :label="d.name + ' · ' + d.edition + ' (' + d.uses + ' 行引用)'"
            :value="d.id"
          />
        </el-select>
      </el-form-item>
    </el-form>
    <div class="flex">
      <el-button type="primary" :loading="s.busy" @click="save">确认本单引用</el-button>
      <span class="sub">可分次补充，未选的项目保留缺项提示</span>
    </div>
    <Publisher
      v-if="publish"
      v-model="publish"
      :model="l.model"
      @published="(id, p) => (selected[p] = id)"
    />
  </template>
  <DocsList :docs="editor ? candidates : l.docs" />
</template>
