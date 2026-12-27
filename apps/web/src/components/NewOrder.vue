<script setup lang="ts">
import { ref, reactive } from 'vue'
import { Plus, Trash2 } from 'lucide-vue-next'
import { useRouter } from 'vue-router'
import type { RequestOf } from '@ea/domain'
import { useStore } from '../store'
import UploadBox from './UploadBox.vue'
const open = defineModel<boolean>()
const s = useStore(),
  router = useRouter()
type Order = RequestOf<'createOrder'>
function blank(): Order['lines'][number] {
  return { model: '', category: s.categories[0].category, kind: '标准', quantity: 1, requirement: '' }
}
const form = reactive<Order>({
  code: '',
  ordered: s.workspace.today,
  due: null,
  customer: '',
  lines: [blank()],
  evidence: [],
})
const customers = [...new Set(s.workspace.lines.map((l) => l.customer))]
function suggest(values: string[]) {
  return (search: string, callback: (list: { value: string }[]) => void) =>
    callback(
      values
        .filter((v) => v.includes(search.trim().toUpperCase()))
        .slice(0, 40)
        .map((value) => ({ value })),
    )
}
function modelInfo(name: string) {
  return s.workspace.models.find((m) => m.code === name.trim().toUpperCase())
}
async function create() {
  if (!form.customer.trim() || !form.ordered || form.lines.some((l) => !l.model?.trim() || !l.quantity))
    throw Error('请填完客户、订单日期、型号和数量')
  if (!/^(SO-)?[A-Za-z0-9][A-Za-z0-9_-]{1,36}$/i.test(form.code.trim()))
    throw Error('订单号请使用至少两位字母或数字，可含短横线和下划线')
  for (const l of form.lines) l.category = modelInfo(l.model)?.category || l.category
  const result = await s.submit('createOrder', form, '订单已受理，已生成设备码')
  open.value = false
  const line = s.workspace.lines.find((l) => l.orderId === result.id)
  if (line) router.push('/line/' + line.id)
}
</script>
<template>
  <el-dialog
    v-model="open"
    title="新建订单"
    width="920px"
    top="6vh"
    :close-on-click-modal="false"
    destroy-on-close
  >
    <el-form label-position="top">
      <div class="grid two">
        <el-form-item label="订单编号" required>
          <el-input v-model="form.code" placeholder="例如 26122101，自动补齐 SO- 前缀" />
        </el-form-item>
        <el-form-item label="客户名称" required>
          <el-autocomplete
            v-model="form.customer"
            :fetch-suggestions="suggest(customers)"
            placeholder="搜索或输入新客户名称"
            clearable
          />
        </el-form-item>
        <el-form-item label="订单日期" required>
          <el-date-picker v-model="form.ordered" value-format="YYYY-MM-DD" :clearable="false" />
        </el-form-item>
        <el-form-item label="计划发货日">
          <el-date-picker v-model="form.due" value-format="YYYY-MM-DD" placeholder="选择日期" />
        </el-form-item>
      </div>
      <div class="flex section-title">
        <h3>订购明细</h3>
        <span class="sub">同型号合并为一行</span>
        <div class="fill" />
        <el-button link type="primary" @click="form.lines.push(blank())">
          <Plus :size="15" />
          添加型号
        </el-button>
      </div>
      <div class="order-input" v-for="(l, i) in form.lines" :key="i">
        <el-autocomplete
          v-model="l.model"
          :fetch-suggestions="suggest(s.workspace.models.map((m) => m.code))"
          placeholder="选择或输入新型号"
          @update:model-value="(name: string) => (l.category = modelInfo(name)?.category || l.category)"
          clearable
        />
        <el-select aria-label="产品类别" v-model="l.category" :disabled="!!modelInfo(l.model)">
          <el-option v-for="r in s.categories" :key="r.category" :value="r.category" :label="r.category" />
        </el-select>
        <el-select v-model="l.kind">
          <el-option value="标准" />
          <el-option value="非标" />
        </el-select>
        <el-input-number
          v-model="l.quantity"
          :min="1"
          :max="500"
          :precision="0"
          controls-position="right"
        />
        <el-input v-model="l.requirement" placeholder="客户要求 / 备注" />
        <button
          class="icon-btn"
          type="button"
          :disabled="form.lines.length === 1"
          title="移除型号"
          @click="form.lines.splice(i, 1)"
        >
          <Trash2 :size="16" />
        </button>
      </div>
      <el-form-item label="原单截图或凭据" style="margin-top: 20px">
        <UploadBox v-model="form.evidence" :max="3" />
      </el-form-item>
    </el-form>
    <template #footer>
      <div class="flex">
        <span class="sub">
          共 {{ form.lines.length }} 个型号 · {{ form.lines.reduce((a, l) => a + (l.quantity || 0), 0) }} 台
        </span>
        <div class="fill" />
        <el-button @click="open = false">取消</el-button>
        <el-button type="primary" :loading="s.busy" @click="create">受理并生成设备码</el-button>
      </div>
    </template>
  </el-dialog>
</template>
