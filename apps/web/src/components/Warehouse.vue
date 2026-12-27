<script setup lang="ts">
import { ref } from 'vue'
import { fileUrl, lineKey, type Line, type Attachment } from '@ea/domain'
import { useStore } from '../store'
import AttributeInput from './AttributeInput.vue'
import UploadBox from './UploadBox.vue'
const { l } = defineProps<{ l: Line }>()
const s = useStore(),
  wh = l.warehouse,
  weight = ref(wh.weight),
  medium = ref(wh.medium),
  note = ref(wh.note),
  device = ref('')
const rule = s.ruleFor(l)
const fields = rule.fields.filter((f) => f.stage === '入库')
const extras = ref({ ...wh.extras })
const photos = ref(wh.photos.slice()),
  files = ref<Attachment[]>([])
const editable = s.can('build') && !l.archivedAt && l.quantity
async function save() {
  await s.submit(
    'warehouse',
    {
      ...lineKey(l),
      extras: extras.value,
      weight: weight.value || null,
      medium: medium.value,
      note: note.value,
      keep: photos.value.map((p) => p.id),
      images: files.value.map((file) => ({ file, deviceId: device.value || null })),
    },
    '入库资料已保存',
  )
}
</script>
<template>
  <h3 class="block-head">本次入库资料</h3>
  <el-form label-position="top" :disabled="!editable">
    <div class="grid three">
      <el-form-item :required="rule.warehouse.includes('裸机净重')" label="单台裸机净重 (kg)">
        <el-input-number v-model="weight" :min="0.01" :controls="false" :precision="2" />
      </el-form-item>
      <el-form-item :required="rule.warehouse.includes('滤材规格与数量')" label="滤材规格与数量">
        <el-input v-model="medium" placeholder="每台规格、精度、数量和单位" />
      </el-form-item>
      <AttributeInput
        v-for="field in fields"
        :key="field.name"
        :field="field"
        v-model="extras[field.name]"
      />
      <el-form-item label="入库备注"><el-input v-model="note" /></el-form-item>
    </div>
    <div v-if="editable" class="grid two">
      <el-form-item label="本次产品实拍" :required="rule.warehouse.includes('产品视图')">
        <UploadBox v-model="files" image />
      </el-form-item>
      <el-form-item label="新上传照片的适用范围">
        <el-select v-model="device">
          <el-option value="" label="本行设备共用" />
          <el-option
            v-for="d in l.devices.filter((d) => !d.voided)"
            :key="d.id"
            :value="d.id"
            :label="d.code"
          />
        </el-select>
      </el-form-item>
    </div>
  </el-form>
  <div class="flex photos">
    <div v-for="(p, i) in photos" :key="p.id">
      <a :href="fileUrl(p.id)" target="_blank" rel="noopener"><img :src="fileUrl(p.id)" :alt="p.name" /></a>
      <p>
        {{ l.devices.find((d) => d.id === p.deviceId)?.code || '共用照片' }}
        <el-button v-if="editable" link type="danger" @click="photos.splice(i, 1)">移除</el-button>
      </p>
    </div>
  </div>
  <el-button v-if="editable" type="primary" :loading="s.busy" @click="save">保存入库资料</el-button>
</template>
