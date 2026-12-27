<script setup lang="ts">
import { computed, ref } from 'vue'
import type { RequestOf } from '@ea/domain'
import { useStore } from '../store'
type Field = RequestOf<'publishRule'>['fields'][number]
const { stage, index, fields } = defineProps<{ stage: Field['stage']; index: number; fields: Field[] }>()
const emit = defineEmits<{ close: []; save: [field: Field] }>()
const store = useStore()
const original = fields[index]
const library = new Map(
  [...store.workspace.rules.flatMap((r) => r.fields), ...fields].map((f) => [f.name, f]),
)
const choices = [...library.keys()].filter(
  (name) => !fields.some((f) => f.stage === stage && f.name === name),
)
const create = ref(!choices.length && !original)
const empty = (): Field => ({
  name: '',
  kind: '文本',
  unit: '',
  stage,
  options: [],
  required: false,
  prefill: stage === '制造',
  shared: false,
  part: '',
})
const form = ref<Field>(original ? { ...original } : empty())
const options = ref('')
const manufacturing = stage === '制造'
const groups = computed(() => [...new Set(fields.map((f) => f.part).filter(Boolean))])
function pick(name: string) {
  const def = library.get(name)!
  form.value = { ...empty(), name, kind: def.kind, unit: def.unit, options: def.options }
}
function save() {
  const f = {
    ...form.value,
    name: form.value.name.trim(),
    unit: form.value.unit.trim(),
    part: form.value.shared ? (form.value.part || '').trim() : '',
  }
  if (!f.name) throw Error('请选择或输入属性名称')
  if (!original && create.value) {
    if (library.has(f.name)) throw Error('属性已存在，请从属性库中选用。每个环节只需添加一次。')
    f.options =
      f.kind === '单选'
        ? options.value
            .split(/[，,、\n]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : []
    if (f.kind === '单选' && (!f.options.length || new Set(f.options).size !== f.options.length))
      throw Error('请填写不重复的单选项')
  }
  emit('save', f)
}
</script>
<template>
  <el-dialog
    :model-value="true"
    @close="emit('close')"
    :title="stage + ' · ' + (original ? '编辑属性规则' : '添加属性')"
    width="500px"
    :close-on-click-modal="false"
  >
    <el-form label-position="top" @submit.prevent="save">
      <el-form-item v-if="!original">
        <el-radio-group v-model="create" @change="form = empty()">
          <el-radio-button :value="false" :disabled="!choices.length">从属性库选用</el-radio-button>
          <el-radio-button :value="true">新建属性</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <template v-if="create">
        <el-form-item label="属性名称" required>
          <el-input v-model="form.name" maxlength="30" placeholder="输入属性名称" />
        </el-form-item>
        <div class="grid two">
          <el-form-item label="数据类型">
            <el-select v-model="form.kind">
              <el-option v-for="k in ['文本', '数值', '单选']" :key="k" :value="k" />
            </el-select>
          </el-form-item>
          <el-form-item label="单位">
            <el-input v-model="form.unit" placeholder="可不填" maxlength="15" />
          </el-form-item>
        </div>
        <el-form-item v-if="form.kind === '单选'" label="可选值" required>
          <el-input placeholder="多个选项用逗号分隔" v-model="options" />
        </el-form-item>
        <p class="sub">属性名称、类型、单位和可选值发布后固定，可跨类别共用。</p>
      </template>
      <template v-else>
        <el-form-item v-if="!original" label="属性名称" required>
          <el-select filterable :model-value="form.name" @change="pick" placeholder="搜索已有属性">
            <el-option v-for="k in choices" :key="k" :value="k" />
          </el-select>
        </el-form-item>
        <div class="notice" v-if="form.name">
          <b>{{ form.name }}</b>
          　{{ form.kind }}　{{ form.unit }} {{ form.options.join('、') }}
        </div>
      </template>
      <el-checkbox v-model="form.required">必填</el-checkbox>
      <template v-if="manufacturing">
        <el-checkbox v-model="form.prefill">允许历史或基线预填</el-checkbox>
        <el-checkbox v-model="form.shared" :disabled="form.name === '备注'">销售、售后可查</el-checkbox>
        <el-form-item label="配件名称" v-if="form.shared">
          <el-select
            v-model="form.part"
            value-on-clear=""
            clearable
            filterable
            allow-create
            default-first-option
            placeholder="选择或输入配件名称，留空仅在实装参数中显示"
          >
            <el-option v-for="g in groups" :key="g" :value="g" />
          </el-select>
          <p class="sub">同一配件下的属性会合并展示在单机配件清单中。</p>
        </el-form-item>
      </template>
      <p class="sub" v-else>扩展项仅用于本次内部填报，不能预填。</p>
    </el-form>
    <template #footer>
      <el-button @click="emit('close')">取消</el-button>
      <el-button type="primary" @click="save">{{ original ? '应用修改' : '加入配置单' }}</el-button>
    </template>
  </el-dialog>
</template>
