<script setup lang="ts">
import { ref, computed, nextTick } from 'vue'
import QRCode from 'qrcode'
import { Printer } from 'lucide-vue-next'
import { lineKey, pad, type Line } from '@ea/domain'
import { useStore } from '../store'
const { l } = defineProps<{ l: Line }>()
const s = useStore(),
  batchId = ref(''),
  active = ref<Line['devices'][number]>(),
  secure = ref(false),
  legible = ref(false),
  scanned = ref(''),
  reason = ref('')
const batch = (d: Line['devices'][number]) => l.batches.find((b) => b.id === d.batchId)!
const printable = (d: Line['devices'][number]) => !d.voided && batch(d).result?.passed
const matches = computed(() => l.devices.filter((d) => !batchId.value || d.batchId === batchId.value))
const passed = computed(
  () => active.value && active.value.code === scanned.value.trim() && secure.value && legible.value,
)
const stickers = ref<{ code: string; image: string }[]>([])
async function print(list: Line['devices']) {
  if (!list.length) throw Error('当前没有可以打印的设备')
  const labels = await Promise.all(
    list.map(async (d) => ({
      code: d.code,
      image: await QRCode.toDataURL(d.code, { width: 340, margin: 2 }),
    })),
  )
  await s.submit(
    'print',
    { ...lineKey(l), devices: list.map((d) => d.id) },
    '已生成标签，打印不代表贴码核验通过',
  )
  stickers.value = labels
  await nextTick()
  await Promise.all(
    [...document.querySelectorAll<HTMLImageElement>('#stickers img')].map((i) => i.decode()),
  )
  window.print()
}
function check(d: Line['devices'][number]) {
  active.value = d
  secure.value = false
  legible.value = false
  scanned.value = ''
  reason.value = ''
}
async function save() {
  if (!active.value || !scanned.value.trim()) throw Error('请扫描或输入实际标签上的设备码')
  await s.submit(
    'label',
    {
      ...lineKey(l),
      deviceId: active.value.id,
      scanned: scanned.value,
      secure: secure.value,
      legible: legible.value,
      reason: reason.value,
    },
    passed.value ? '核验通过' : '已记录失败，请整改复核',
  )
  active.value = undefined
}
</script>
<template>
  <div class="flex block-head">
    <h3>设备贴码</h3>
    <span class="sub">仅可对测试合格的批次操作</span>
    <div class="fill" />
    <el-select v-model="batchId" clearable placeholder="全部批次" style="width: 145px">
      <el-option v-for="b in l.batches" :value="b.id" :key="b.id" :label="'B' + pad(b.seq)" />
    </el-select>
    <el-button
      v-if="s.can('build')"
      :disabled="!matches.some(printable)"
      @click="print(matches.filter(printable))"
    >
      <Printer :size="15" />
      打印合格批次
    </el-button>
  </div>
  <table class="data">
    <thead>
      <tr>
        <th>设备码</th>
        <th>所属批次</th>
        <th>打印次数</th>
        <th>最近核验</th>
        <th>操作</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="d in matches" :key="d.id">
        <td>{{ d.code }}</td>
        <td>
          B{{ pad(batch(d).seq) }} ·
          {{ batch(d).result?.passed ? '合格' : batch(d).result ? '不合格' : '待测' }}
        </td>
        <td>{{ d.prints }}</td>
        <td>
          <span
            class="badge"
            :class="d.voided ? 'gray' : d.check === '通过' ? 'green' : d.check === '失败' ? 'red' : 'amber'"
          >
            {{ d.voided ? '已失效' : d.check || '待核验' }}
          </span>
        </td>
        <td>
          <template v-if="s.can('build')">
            <el-button link type="primary" :disabled="!printable(d)" @click="print([d])">
              {{ d.prints ? '补打' : '打印' }}
            </el-button>
            <el-button link type="primary" :disabled="!printable(d) || !!l.archivedAt" @click="check(d)">
              贴码核验
            </el-button>
          </template>
        </td>
      </tr>
    </tbody>
  </table>
  <el-dialog
    :model-value="!!active"
    title="贴码核验"
    width="530px"
    append-to-body
    @close="active = undefined"
  >
    <p class="notice">目标设备　{{ active?.code }}</p>
    <el-input v-model="scanned" clearable placeholder="扫描或输入实物标签上的设备码" />
    <el-checkbox v-model="secure">标签已贴牢</el-checkbox>
    <el-checkbox v-model="legible">内容清晰可读</el-checkbox>
    <el-input v-if="!passed" v-model="reason" placeholder="未通过时必须填写原因" />
    <template #footer>
      <el-button @click="active = undefined">取消</el-button>
      <el-button :type="passed ? 'primary' : 'danger'" :loading="s.busy" @click="save">
        {{ passed ? '确认通过' : '记录核验失败' }}
      </el-button>
    </template>
  </el-dialog>
  <Teleport to="body">
    <div id="stickers">
      <div v-for="p in stickers" :key="p.code">
        <img :src="p.image" />
        <b>
          {{ l.model }}
          <br />
          {{ p.code }}
        </b>
      </div>
    </div>
  </Teleport>
</template>
