<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  PanelLeft,
  ChevronRight,
  ChevronDown,
  ClipboardList,
  ListChecks,
  ScanLine,
  Boxes,
  ListTree,
  Files,
  Layers3,
  ChartNoAxesCombined,
  Users,
  LogOut,
  Search,
  Box,
  ArrowLeftRight,
  Check,
} from 'lucide-vue-next'
import { api, roles } from '@ea/domain'
import { useStore } from './store'
const s = useStore(),
  route = useRoute(),
  router = useRouter()
const folded = ref(false),
  lookup = ref(''),
  login = ref(''),
  password = ref(''),
  picker = ref(false),
  trying = ref(false)
const nav = computed(() =>
  [
    {
      group: '工作台',
      items: [
        { to: '/orders', icon: ClipboardList, name: '订单总览', show: s.staff },
        { to: '/todo', icon: ListChecks, name: '待办事项', show: s.staff, count: s.workCount },
        { to: '/devices', icon: ScanLine, name: '设备全景查询', show: s.can('trace') },
      ],
    },
    {
      group: '资料中心',
      items: [
        {
          to: '/library/categories',
          icon: ListTree,
          name: '类别配置',
          show: s.can('tech') || s.can('admin'),
        },
        { to: '/library/models', icon: Boxes, name: '产品型号', show: s.can('tech') || s.can('build') },
        { to: '/library/docs', icon: Files, name: '技术文档', show: s.can('tech') },
        { to: '/library/bases', icon: Layers3, name: '配置基线', show: s.can('tech') || s.can('build') },
      ],
    },
    {
      group: '管理',
      items: [
        { to: '/reports', icon: ChartNoAxesCombined, name: '统计分析', show: s.can('report') },
        { to: '/users', icon: Users, name: '用户与权限', show: s.can('admin') },
      ],
    },
  ]
    .map((g) => ({ ...g, items: g.items.filter((x) => x.show) }))
    .filter((g) => g.items.length),
)
const detail = computed(() => route.path.startsWith('/line/'))
const current = computed(() => (detail.value ? '/orders' : route.path))
const parent = computed(() => nav.value.find((g) => g.items.some((i) => i.to === current.value)))
watch([() => s.ready, () => route.path], () => {
  if (s.ready && s.session.user && !parent.value && nav.value.length) router.replace(s.start)
})
onMounted(s.boot)
function find() {
  if (lookup.value.trim()) {
    router.push({
      path: '/devices',
      query: { q: lookup.value.trim(), view: /^EQ[-_]/i.test(lookup.value.trim()) ? 'parts' : 'auto' },
    })
    lookup.value = ''
  }
}
async function signIn(profile?: string) {
  trying.value = true
  try {
    s.enter(
      profile
        ? await api('demoLogin', { login: profile })
        : await api('login', { login: login.value, password: password.value }),
    )
  } finally {
    trying.value = false
  }
}
function menu(v: string) {
  if (v === 'logout') s.signout()
  else picker.value = true
}
</script>
<template>
  <div v-if="!s.ready" class="splash">
    <img src="/mark.svg" />
    正在加载工作台…
  </div>
  <div v-else-if="!s.session.user" class="login-screen">
    <form class="login-card" @submit.prevent="signIn()">
      <img src="/mark.svg" width="46" />
      <h1>设备档案系统</h1>
      <p>请使用你的企业账号登录</p>
      <el-input v-model="login" placeholder="登录账号" size="large" autocomplete="username" />
      <el-input
        v-model="password"
        placeholder="密码"
        type="password"
        show-password
        size="large"
        autocomplete="current-password"
      />
      <el-button type="primary" native-type="submit" size="large" :loading="trying">登录</el-button>
      <el-button v-if="s.session.demo" @click="picker = true">选择演示账号</el-button>
    </form>
  </div>
  <div v-else class="shell" :class="{ folded }">
    <aside class="side">
      <router-link class="brand" :to="s.start">
        <img src="/mark.svg" width="35" />
        <b>设备档案系统</b>
      </router-link>
      <nav v-for="g in nav" :key="g.group">
        <div class="nav-title">{{ g.group }}</div>
        <router-link
          v-for="item in g.items"
          :key="item.to"
          :title="item.name"
          :class="{ active: current === item.to }"
          :to="item.to"
        >
          <component :is="item.icon" :size="19" />
          <span>{{ item.name }}</span>
          <small v-if="'count' in item && item.count">{{ item.count }}</small>
        </router-link>
      </nav>
      <div class="side-foot">
        <Box :size="17" />
        <span>产品配置管理</span>
        <small>v0.1</small>
      </div>
    </aside>
    <div class="stage">
      <header>
        <button class="icon-btn" title="折叠导航" @click="folded = !folded">
          <PanelLeft :size="19" />
        </button>
        <i class="divider" />
        <span>{{ parent?.group }}</span>
        <ChevronRight :size="14" />
        <router-link :to="current">{{ parent?.items.find((i) => i.to === current)?.name }}</router-link>
        <template v-if="detail">
          <ChevronRight :size="14" />
          <b>订单详情</b>
        </template>
        <div class="fill" />
        <form v-if="s.can('trace')" class="quick-search" @submit.prevent="find">
          <Search :size="16" />
          <input
            v-model="lookup"
            :placeholder="s.can('salesDocs') ? '搜订单、型号或设备码' : '输入设备码查档'"
            aria-label="快捷查档"
          />
          <ScanLine :size="17" @click="find" />
        </form>
        <button v-if="s.session.demo" class="env" @click="picker = true">
          <span />
          本地演示
        </button>
        <i class="divider" />
        <el-dropdown trigger="click" @command="menu">
          <button class="profile">
            <span class="portrait">{{ s.session.user.name[0] }}</span>
            <b>{{ s.session.user.name }}</b>
            <ChevronDown :size="15" />
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item disabled>
                {{
                  s.session.user.login === 'demo'
                    ? '综合演示账号'
                    : s.session.user.roles.map((r) => roles[r]).join(' · ')
                }}
              </el-dropdown-item>
              <el-dropdown-item v-if="s.session.demo" command="switch">
                <ArrowLeftRight :size="15" />
                切换演示账号
              </el-dropdown-item>
              <el-dropdown-item divided command="logout">
                <LogOut :size="15" />
                退出登录
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </header>
      <main><router-view :key="route.path" /></main>
    </div>
  </div>
  <el-dialog v-model="picker" title="切换演示账号" width="460px">
    <div class="profiles">
      <button v-for="p in s.session.profiles" :key="p.login" :disabled="trying" @click="signIn(p.login)">
        <span class="portrait">{{ p.name[0] }}</span>
        <strong>{{ p.name }}</strong>
        <span>{{ p.login === 'demo' ? '综合演示账号' : p.roles.map((r) => roles[r]).join(' · ') }}</span>
        <Check v-if="p.login === s.session.user?.login" :size="18" />
      </button>
    </div>
  </el-dialog>
</template>
