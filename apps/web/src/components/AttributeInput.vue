<script setup lang="ts">
import type { RequestOf } from '@ea/domain'
const { field, hint } = defineProps<{ field: RequestOf<'publishRule'>['fields'][number]; hint?: string }>()
const value = defineModel<string>()
</script>
<template>
  <el-form-item
    :required="field.required"
    :label="field.name + (field.unit ? ' (' + field.unit + ')' : '')"
  >
    <el-select
      v-if="field.kind === '单选'"
      v-model="value"
      clearable
      :empty-values="[null, undefined]"
      value-on-clear=""
      placeholder="请选择"
    >
      <el-option v-for="v in field.options" :value="v" :key="v" />
    </el-select>
    <el-input
      v-else
      v-model="value"
      :inputmode="field.kind === '数值' ? 'decimal' : 'text'"
      :placeholder="hint || '请输入' + field.name"
      maxlength="180"
    />
    <slot />
  </el-form-item>
</template>
