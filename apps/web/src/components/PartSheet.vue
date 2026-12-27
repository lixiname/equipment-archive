<script setup lang="ts">
import { computed } from 'vue'
import { ScanLine, ArrowUpRight, ChevronDown, PackageSearch } from 'lucide-vue-next'
import { type Line, pad } from '@ea/domain'
import { parts, type Unit } from '../features/panorama'
import { useStore } from '../store'

const { line, device } = defineProps<{ line: Line; device: Unit }>()
const s = useStore()
const rule = computed(() => s.ruleFor(line))
const list = computed(() => parts(line, rule.value))
const batch = computed(() => line.batches.find((b) => b.id === device.batchId)!)
</script>

<template>
  <div class="panel pad dossier">
    <div class="flex">
      <ScanLine :size="22" class="primary" />
      <h2>{{ device.code }}</h2>
      <span
        class="badge"
        :class="
          device.voided
            ? 'gray'
            : device.check === '通过'
              ? 'green'
              : device.check === '失败'
                ? 'red'
                : 'amber'
        "
      >
        {{
          device.voided
            ? '已失效'
            : device.check === '通过'
              ? '贴码通过'
              : device.check === '失败'
                ? '核验失败'
                : '待核验'
        }}
      </span>
      <div class="fill" />
      <router-link v-if="s.staff" :to="'/line/' + line.id" class="link">
        订单详情
        <ArrowUpRight :size="15" />
      </router-link>
    </div>
    <div class="spec-grid">
      <div>
        产品型号
        <b>{{ line.model }}</b>
      </div>
      <div>
        客户
        <b>{{ line.customer }}</b>
      </div>
      <div>
        订单编号
        <b>{{ line.order }}</b>
      </div>
      <div>
        所属批次
        <b>B{{ pad(batch.seq) }}</b>
      </div>
    </div>
    <h3 class="flex">
      <PackageSearch :size="19" class="primary" />
      出厂配件清单
      <span class="badge" :class="line.archivedAt ? 'blue' : 'gray'">
        {{ line.archivedAt ? '已归档' : '未归档' }}
      </span>
    </h3>
    <p>
      {{
        line.archivedAt ? '依据本单归档的实装和入库记录。' : '当前为本单已填写的实装和入库记录，尚未归档。'
      }}现场更换过的配件需另行核对。
    </p>
    <dl v-if="list.length" class="parts-list">
      <div v-for="[key, value] in list" :key="key">
        <dt>{{ key }}</dt>
        <dd :class="{ unknown: !value }">{{ value || '未登记' }}</dd>
      </div>
    </dl>
    <p v-else>该类别暂未配置可查询的配件。</p>
    <details :key="device.id">
      <summary>
        实装参数与测试依据
        <ChevronDown :size="16" />
      </summary>
      <div v-if="Object.keys(line.spec).length" class="spec-grid">
        <div v-for="f in rule.fields.filter((f) => f.stage === '制造' && line.spec[f.name])" :key="f.name">
          {{ f.name }}
          <b>{{ line.spec[f.name] }} {{ f.unit }}</b>
        </div>
      </div>
      <p v-else>尚无实装记录</p>
      <h4>批次测试 · B{{ pad(batch.seq) }}</h4>
      <div v-if="batch.result" class="spec-grid">
        <div>
          本批结论
          <b>{{ batch.result.passed ? '合格' : '不合格' }}</b>
        </div>
        <div>
          电流 (A)
          <b>{{ batch.result.current }}</b>
        </div>
        <div>
          流量 (m³/h)
          <b>{{ batch.result.flow }}</b>
        </div>
        <div>
          压力 (kgf/cm²)
          <b>{{ batch.result.pressure }}</b>
        </div>
      </div>
      <p v-if="batch.testedAt">最近测试　{{ batch.testedAt }} · 第 {{ batch.revision }} 次</p>
      <p v-else>本批尚未测试</p>
    </details>
  </div>
</template>
<style scoped>
.parts-list {
  margin: 16px 0 20px;
  border: 1px solid var(--stroke);
  border-radius: 9px;
  overflow: hidden;
}
.parts-list > div {
  display: grid;
  grid-template-columns: clamp(128px, 21%, 168px) minmax(0, 1fr);
  line-height: 22px;
}
.parts-list > div + div {
  border-top: 1px solid var(--stroke);
}
.parts-list dt {
  padding: 11px 18px;
  background: #f7f9fd;
  color: #52637d;
}
.parts-list dd {
  margin: 0;
  padding: 11px 20px;
  font-size: 15px;
  font-weight: 550;
  overflow-wrap: anywhere;
}
.parts-list .unknown {
  color: var(--muted);
  font-weight: 400;
}
summary {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--primary);
  cursor: pointer;
  font-size: 14px;
}
details[open] summary svg {
  transform: rotate(180deg);
}
</style>
