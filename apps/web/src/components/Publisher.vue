<script setup lang="ts">
import { reactive, computed } from 'vue'
import { useStore } from '../store'
import type { RequestOf } from '@ea/domain'
import UploadBox from './UploadBox.vue'
const open = defineModel<boolean>()
const props = defineProps<{ model?: string; source?: RequestOf<'publish'> }>()
const emit = defineEmits<{ published: [string, string] }>()
const s = useStore()
const f = reactive<RequestOf<'publish'>>({
  models: props.model ? [props.model] : [],
  name: '',
  purpose: '说明书',
  edition: 'V1.0',
  visibility: '内部',
  files: [],
  ...props.source,
})
const image = computed(() => f.purpose.includes('图'))
function resetPurpose() {
  f.files = []
  f.visibility = '内部'
}
async function send() {
  if (!f.files.length || !f.models.length || !f.name.trim() || !f.edition.trim())
    throw Error('请选择型号并填写名称、版次和文件')
  const { id } = await s.submit('publish', f, '已发布文档版次')
  emit('published', id, f.purpose)
  open.value = false
}
</script>
<template>
  <el-dialog
    v-model="open"
    append-to-body
    width="610px"
    :title="source ? '发布新版本' : '发布技术文档'"
    :close-on-click-modal="false"
  >
    <el-form label-position="top">
      <el-form-item required label="适用型号">
        <el-select v-model="f.models" multiple filterable>
          <el-option v-for="m in s.workspace.models" :value="m.code" :key="m.id" />
        </el-select>
      </el-form-item>
      <div class="grid two">
        <el-form-item required label="文档用途">
          <el-select v-model="f.purpose" :disabled="!!source" @change="resetPurpose">
            <el-option
              v-for="name in [
                '说明书',
                '尺寸图',
                '加工图',
                '曲线图',
                '警告图',
                '安装示意图',
                '装配图',
                '爆炸图',
                '设计原图',
              ]"
              :key="name"
              :value="name"
            />
          </el-select>
        </el-form-item>
        <el-form-item required label="名称">
          <el-input v-model="f.name" :disabled="!!source" />
        </el-form-item>
        <el-form-item required label="版次">
          <el-input v-model="f.edition" placeholder="例如 V2.0" />
        </el-form-item>
        <el-form-item label="查阅权限">
          <el-select v-model="f.visibility" :disabled="f.purpose === '设计原图'">
            <el-option value="内部" />
            <el-option value="销售可查" />
          </el-select>
        </el-form-item>
      </div>
      <el-form-item label="技术原件" required>
        <UploadBox :key="f.purpose" v-model="f.files" :image="image" />
      </el-form-item>
      <p class="notice">
        同用途、同名称的文件按版次区分。新版不会替换历史订单引用。销售可查仅用于查档，不代表允许对外提供。
      </p>
    </el-form>
    <template #footer>
      <el-button @click="open = false">取消</el-button>
      <el-button type="primary" :loading="s.busy" @click="send">确认发布</el-button>
    </template>
  </el-dialog>
</template>
