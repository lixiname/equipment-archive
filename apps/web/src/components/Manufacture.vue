<script setup lang="ts">
import { computed, ref, reactive } from 'vue'
import AttributeInput from './AttributeInput.vue'
import { History } from 'lucide-vue-next'
import { lineKey, type Line } from '@ea/domain'
import { useStore } from '../store'
const { l } = defineProps<{ l: Line }>()
const s = useStore(),
  choice = ref('')
const spec = reactive({ ...l.spec })
const fields = s.ruleFor(l).fields.filter((f) => f.stage === '制造')
const choices = computed(() => [
  ...s.workspace.lines
    .filter((x) => x.model === l.model && x.id !== l.id && x.quantity && Object.keys(x.spec).length)
    .map((x) => ({ key: x.id, label: x.order + ' · ' + x.customer, spec: x.spec })),
  ...s.workspace.baselines
    .filter((b) => b.model === l.model)
    .map((b) => ({ key: b.id, label: '基线 · ' + b.name + ' V' + b.rev, spec: b.spec })),
])
const origin = choices.value.find((x) => x.key === l.origin)
if (origin) choice.value = origin.key
const source = computed(() => choices.value.find((c) => c.key === choice.value))
const hints: Record<string, string> = {
  外形尺寸: '长 × 宽 × 高 (mm)',
  入口口径: 'DN50',
  最高耐温: '75 ℃',
  电机功率: '2.2 kW',
  泵浦马力: '3 HP',
}
const enabled = s.can('build') && !l.archivedAt && l.quantity
function copy() {
  for (const f of fields)
    if (f.prefill && source.value?.spec[f.name]) spec[f.name] = source.value.spec[f.name]
}
async function save() {
  await s.submit('build', { ...lineKey(l), spec }, '本次实装已记录')
}
</script>
<template>
  <div class="flex block-head">
    <h3>制造参数与实装配件</h3>
    <span class="sub">同型号 {{ l.quantity }} 台共用</span>
  </div>
  <div v-if="enabled" class="notice flex">
    <History :size="17" />
    参考记录
    <el-select
      v-model="choice"
      filterable
      clearable
      style="width: 330px"
      placeholder="选择历史订单或已批准基线"
    >
      <el-option v-for="c in choices" :key="c.key" :value="c.key" :label="c.label" />
    </el-select>
    <el-button :disabled="!source" @click="copy">整套预填参数</el-button>
    <span class="sub">也可单击各项参考值，按实物核对后保存</span>
  </div>
  <el-form label-position="top" class="grid three" :disabled="!enabled">
    <AttributeInput
      v-for="field in fields"
      :key="field.name"
      :field="field"
      v-model="spec[field.name]"
      :hint="enabled ? hints[field.name] : '—'"
    >
      <button
        v-if="enabled && field.prefill && source?.spec[field.name]"
        type="button"
        class="link small"
        @click="spec[field.name] = source!.spec[field.name]"
      >
        参考值　{{ source.spec[field.name] }}
      </button>
    </AttributeInput>
  </el-form>
  <el-button v-if="enabled" type="primary" :loading="s.busy" @click="save">保存实装</el-button>
</template>
