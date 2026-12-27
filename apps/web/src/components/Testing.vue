<script setup lang="ts">
import { computed, ref } from 'vue'
import AttributeInput from './AttributeInput.vue'
import { Split, FlaskConical } from 'lucide-vue-next'
import { lineKey, pad, type Line } from '@ea/domain'
import { useStore } from '../store'
const { l } = defineProps<{ l: Line }>()
const s = useStore(),
  editable = s.can('build') && !l.archivedAt && l.quantity
const fields = s.ruleFor(l).fields.filter((f) => f.stage === '测试')
const extras = ref<Record<string, string>>({})
const missing = l.progress[1].missing
const devices = (id: string) => l.devices.filter((d) => d.batchId === id && !d.voided)
const batches = computed(() => l.batches.filter((b) => devices(b.id).length))
const active = ref(l.batches[0]),
  action = ref(''),
  selection = ref<string[]>([])
const current = ref(''),
  flow = ref<number>(),
  pressure = ref<number>(),
  passed = ref<boolean>(),
  note = ref('')
function open(b: Line['batches'][number], name: string) {
  active.value = b
  action.value = name
  selection.value = []
  extras.value = {}
  current.value = ''
  flow.value = pressure.value = passed.value = undefined
  note.value = ''
}
async function submit() {
  const args = { ...lineKey(l), batchId: active.value.id }
  if (action.value === '拆分批次') {
    await s.submit('split', { ...args, devices: selection.value }, '已拆分，两个批次分别记录结果')
  } else {
    if (!current.value || flow.value == null || pressure.value == null || passed.value == null)
      throw Error('请填写实测值并选择结论')
    await s.submit(
      'test',
      {
        ...args,
        result: {
          extras: extras.value,
          current: current.value,
          flow: flow.value,
          pressure: pressure.value,
          passed: passed.value,
          note: note.value,
        },
      },
      '本批测试结果已保存',
    )
  }
  action.value = ''
}
</script>
<template>
  <h3 class="block-head">批次测试</h3>
  <div v-if="missing.length" class="notice warn">
    制造填报尚未完成。请先补齐{{ missing.join('、') }}，再填写测试结果。
  </div>
  <div class="batch" v-for="b in batches" :key="b.id">
    <div class="flex">
      <b>B{{ pad(b.seq) }}　{{ devices(b.id).length }} 台</b>
      <span class="badge" :class="b.result ? (b.result.passed ? 'green' : 'red') : 'amber'">
        {{ !b.result ? '待测试' : b.result.passed ? '合格' : '不合格' }}
      </span>
      <span class="sub" v-if="b.result">第 {{ b.revision }} 次 · {{ b.testedAt }}</span>
      <div class="fill" />
      <template v-if="editable">
        <el-button v-if="!b.result && devices(b.id).length > 1" @click="open(b, '拆分批次')">
          <Split :size="14" />
          拆分批次
        </el-button>
        <el-button
          type="primary"
          :disabled="!!missing.length"
          @click="open(b, b.result ? '原批复测' : '填写测试结果')"
        >
          <FlaskConical :size="15" />
          {{ b.result ? '原批复测' : '填写测试结果' }}
        </el-button>
      </template>
    </div>
    <div class="spec-grid" v-if="b.result">
      <div>
        电流 (A)
        <b>{{ b.result.current }}</b>
      </div>
      <div>
        流量 (m³/h)
        <b>{{ b.result.flow }}</b>
      </div>
      <div>
        最高压力 (kgf/cm²)
        <b>{{ b.result.pressure }}</b>
      </div>
      <div v-for="field in fields" :key="field.name">
        {{ field.name }} {{ field.unit }}
        <b>{{ b.result.extras?.[field.name] || '—' }}</b>
      </div>
      <div>
        备注
        <b>{{ b.result.note || '—' }}</b>
      </div>
    </div>
    <div class="chipset">
      <span v-for="d in devices(b.id)" :key="d.id">{{ d.code }}</span>
    </div>
  </div>
  <el-dialog
    :model-value="!!action"
    @close="action = ''"
    :title="action + ' · B' + pad(active.seq)"
    width="550px"
    append-to-body
  >
    <template v-if="action === '拆分批次'">
      <p class="notice">选中的设备移至新批次，至少保留一台在原批次。</p>
      <el-checkbox-group v-model="selection" :max="devices(active.id).length - 1" class="checks">
        <el-checkbox v-for="d in devices(active.id)" :value="d.id" :key="d.id">{{ d.code }}</el-checkbox>
      </el-checkbox-group>
    </template>
    <el-form v-else label-position="top">
      <p class="notice" v-if="active.result">复测将更新本批最终结果，保留批次编号并递增修订号。</p>
      <el-form-item label="运行电流 (A)" required>
        <el-input v-model="current" placeholder="单个读数或三相读数，如 4.1/4.2/4.1" />
      </el-form-item>
      <div class="grid two">
        <el-form-item label="运行流量 (m³/h)" required>
          <el-input-number :controls="false" :min="0" v-model="flow" />
        </el-form-item>
        <el-form-item label="运行最高压力 (kgf/cm²)" required>
          <el-input-number :controls="false" :min="0" v-model="pressure" />
        </el-form-item>
      </div>
      <AttributeInput
        v-for="field in fields"
        :key="field.name"
        :field="field"
        v-model="extras[field.name]"
      />
      <el-form-item label="测试结论" required>
        <el-radio-group v-model="passed">
          <el-radio :value="true">合格</el-radio>
          <el-radio :value="false">不合格</el-radio>
        </el-radio-group>
      </el-form-item>
      <el-form-item label="测试备注"><el-input v-model="note" type="textarea" /></el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="action = ''">取消</el-button>
      <el-button
        type="primary"
        :disabled="action === '拆分批次' && !selection.length"
        :loading="s.busy"
        @click="submit"
      >
        确认{{ action === '拆分批次' ? '拆分' : '保存' }}
      </el-button>
    </template>
  </el-dialog>
</template>
