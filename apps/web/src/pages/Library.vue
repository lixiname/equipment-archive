<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import { Plus, Search, ExternalLink } from 'lucide-vue-next'
import { useStore } from '../store'
import type { Workspace, RequestOf } from '@ea/domain'
import DocsList from '../components/DocsList.vue'
import Publisher from '../components/Publisher.vue'
const s = useStore(),
  route = useRoute(),
  tab = String(route.params.tab)
const title = tab === 'models' ? '产品型号' : tab === 'docs' ? '技术文档' : '配置基线'
const q = ref(''),
  drawer = ref(false),
  publishing = ref(false),
  source = ref<RequestOf<'publish'>>()
const extra = ref<string[]>([])
const record = ref(''),
  show = (id: string) => {
    record.value = id
    extra.value = []
    drawer.value = true
  }
const includes = (...values: string[]) =>
  values.some((v) => v.toUpperCase().includes(q.value.trim().toUpperCase()))
const models = computed(() => s.workspace.models.filter((m) => includes(m.code, m.category)))
const versions = computed(() =>
  s.workspace.catalog.filter((d) => includes(d.name, d.edition, d.purpose, ...d.models)),
)
const bases = computed(() => s.workspace.baselines.filter((d) => includes(d.model, d.name, d.source)))
const model = computed(() => s.workspace.models.find((m) => m.code === record.value))
const doc = computed(() => s.workspace.catalog.find((d) => d.id === record.value))
const base = computed(() => s.workspace.baselines.find((d) => d.id === record.value))
const hits = computed(() =>
  s.workspace.lines.filter((l) =>
    tab === 'models'
      ? l.model === record.value
      : tab === 'docs'
        ? l.docs.some((d) => d.id === record.value)
        : l.origin === record.value,
  ),
)
const lines = (code: string) => s.workspace.lines.filter((l) => l.model === code)
async function recommend() {
  if (!doc.value || !extra.value.length) return
  await s.submit('recommend', { versionId: doc.value.id, models: extra.value }, '已有版次可供新型号引用')
  extra.value = []
}
function publish(doc?: Workspace['catalog'][number]) {
  source.value = doc
    ? {
        purpose: doc.purpose,
        name: doc.name,
        models: [...doc.models],
        visibility: doc.visibility,
        edition: '',
        files: [],
      }
    : undefined
  publishing.value = true
}
</script>
<template>
  <div class="page-title">
    <h1>{{ title }}</h1>
    <div class="fill" />
    <el-button v-if="tab === 'docs'" type="primary" @click="publish()">
      <Plus :size="16" />
      发布技术文档
    </el-button>
  </div>
  <div class="panel grid-panel">
    <div class="tools">
      <el-input
        class="wide-search"
        v-model="q"
        :prefix-icon="Search"
        placeholder="搜索型号或关键词"
        clearable
      />
      <span class="sub" v-if="tab === 'bases'">在订单详情的研发资料中，可从本单图版和实装提炼基线。</span>
      <span class="sub" v-if="tab === 'models'">新型号在受理订单时登记，点击型号可查看历史订单。</span>
    </div>
    <table v-if="tab === 'models'" class="data">
      <thead>
        <tr>
          <th>型号</th>
          <th>产品类别</th>
          <th>历史订单</th>
          <th>有效台数</th>
          <th>基线版本</th>
          <th>最近下单</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr class="click-row" v-for="m in models" :key="m.id" @click="show(m.code)">
          <td class="code">{{ m.code }}</td>
          <td>
            <router-link
              v-if="s.can('tech') || s.can('admin')"
              class="link"
              :to="{ path: '/library/categories', query: { name: m.category } }"
              @click.stop
            >
              {{ m.category }}
            </router-link>
            <template v-else>{{ m.category }}</template>
          </td>
          <td>{{ lines(m.code).length }}</td>
          <td>{{ lines(m.code).reduce((n, l) => n + l.quantity, 0) }}</td>
          <td>{{ s.workspace.baselines.filter((b) => b.model === m.code).length }}</td>
          <td>{{ lines(m.code)[0]?.ordered || '—' }}</td>
          <td><button class="link">查看历史</button></td>
        </tr>
      </tbody>
    </table>
    <table v-else-if="tab === 'docs'" class="data">
      <thead>
        <tr>
          <th>文档名称</th>
          <th>用途</th>
          <th>版次</th>
          <th>查阅范围</th>
          <th>适用型号</th>
          <th>引用行数</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr class="click-row" v-for="d in versions" :key="d.id" @click="show(d.id)">
          <td class="code">{{ d.name }}</td>
          <td>{{ d.purpose }}</td>
          <td>
            <span class="tag">{{ d.edition }}</span>
          </td>
          <td>{{ d.visibility }}</td>
          <td>{{ d.models.length }} 个</td>
          <td>{{ d.uses }}</td>
          <td>
            <button class="link">查看引用</button>
            　
            <button class="link" @click.stop="publish(d)">升版</button>
          </td>
        </tr>
      </tbody>
    </table>
    <table v-else class="data">
      <thead>
        <tr>
          <th>配置方案</th>
          <th>版本</th>
          <th>产品型号</th>
          <th>提炼自</th>
          <th>起步订单</th>
          <th>状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr class="click-row" v-for="b in bases" :key="b.id" @click="show(b.id)">
          <td class="code">{{ b.name }}</td>
          <td>V{{ b.rev }}</td>
          <td>{{ b.model }}</td>
          <td>{{ b.source }}</td>
          <td>{{ s.workspace.lines.filter((l) => l.origin === b.id).length }}</td>
          <td><span class="badge green">已批准</span></td>
          <td><button class="link">查看详情</button></td>
        </tr>
      </tbody>
    </table>
    <el-empty
      v-if="!(tab === 'models' ? models : tab === 'docs' ? versions : bases).length"
      description="暂无匹配资料"
    />
  </div>
  <el-drawer
    v-model="drawer"
    :title="title + ' · ' + (model?.code || doc?.name || base?.name)"
    size="720px"
  >
    <template v-if="tab === 'models' && model && s.can('tech')">
      <h3>适用图版</h3>
      <DocsList :docs="s.workspace.catalog.filter((v) => v.models.includes(model!.code))" />
    </template>
    <template v-if="tab === 'docs' && doc">
      <h3>适用型号</h3>
      <div class="chipset">
        <span v-for="m in doc.models" :key="m">{{ m }}</span>
      </div>
      <div class="flex inset">
        <el-select multiple filterable placeholder="选择新增的适用型号" v-model="extra">
          <el-option
            v-for="m in s.workspace.models.filter((m) => !doc!.models.includes(m.code))"
            :key="m.id"
            :value="m.code"
          />
        </el-select>
        <el-button type="primary" :disabled="!extra.length" :loading="s.busy" @click="recommend">
          添加适用型号
        </el-button>
      </div>
      <DocsList :docs="[doc]" />
    </template>
    <template v-if="tab === 'bases' && base">
      <h3>V{{ base.rev }} · {{ base.model }}</h3>
      <div class="spec-grid">
        <div v-for="(v, k) in base.spec" :key="k">
          {{ k }}
          <b>{{ v }}</b>
        </div>
      </div>
      <DocsList v-if="s.can('tech')" :docs="base.docs" />
    </template>
    <h3 class="block-head">
      {{ tab === 'models' ? '历史订单' : tab === 'docs' ? '当前引用该版本的订单' : '使用该起始版本的订单' }}
    </h3>
    <div v-for="l in hits" :key="l.id" class="batch">
      <div class="flex">
        <router-link :to="'/line/' + l.id" class="link">
          {{ l.order }}
          <ExternalLink :size="14" />
        </router-link>
        {{ l.customer }}
        <span class="fill" />
        {{ l.model }} · {{ l.quantity }} 台
      </div>
      <p>
        {{
          Object.entries(l.spec)
            .slice(0, 5)
            .map(([k, v]) => k + ' ' + v)
            .join('　') || '尚未登记实装'
        }}
      </p>
    </div>
    <el-empty v-if="!hits.length" description="暂无关联订单" />
  </el-drawer>
  <Publisher v-if="publishing" v-model="publishing" :source="source" />
</template>
