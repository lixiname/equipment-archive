<script setup lang="ts">
import { ref } from 'vue'
import { Paperclip, X } from 'lucide-vue-next'
import type { Attachment } from '@ea/domain'
const files = defineModel<Attachment[]>({ required: true })
const props = withDefaults(defineProps<{ image?: boolean; max?: number }>(), { max: 12 })
const input = ref<HTMLInputElement>()
async function add() {
  const list = Array.from(input.value?.files || [])
  input.value!.value = ''
  if (files.value.length + list.length > props.max) throw Error('最多上传 ' + props.max + ' 个文件')
  const items: Attachment[] = []
  for (const file of list) {
    if (
      !['image/png', 'image/jpeg', ...(props.image ? [] : ['application/pdf'])].includes(file.type) ||
      file.size > 8 * 1024 * 1024
    )
      throw Error('文件格式不支持或超过 8 MB')
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
    items.push({ name: file.name, data, mime: file.type as Attachment['mime'] })
  }
  if ([...files.value, ...items].reduce((a, b) => a + b.data.length, 0) > 35 * 1024 * 1024)
    throw Error('一次上传请控制在 26 MB 内')
  files.value = [...files.value, ...items]
}
</script>
<template>
  <div class="upload">
    <input
      ref="input"
      hidden
      :accept="image ? 'image/jpeg,image/png' : 'image/jpeg,image/png,application/pdf'"
      type="file"
      multiple
      @change="add"
    />
    <el-button @click="input?.click()">
      <Paperclip :size="15" />
      选择文件
    </el-button>
    <span class="sub">单个 ≤ 8 MB · {{ image ? 'PNG / JPG' : 'PDF / PNG / JPG' }}</span>
    <div class="flex" v-for="(f, i) in files" :key="i">
      {{ i + 1 }}. {{ f.name }}
      <button class="icon-btn" @click="files.splice(i, 1)"><X :size="14" /></button>
    </div>
  </div>
</template>
