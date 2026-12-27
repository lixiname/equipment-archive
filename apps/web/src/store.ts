import { defineStore } from 'pinia'
import { ref, shallowRef, computed } from 'vue'
import { ElMessage } from 'element-plus/es/components/message/index.mjs'
import {
  api,
  type Workspace,
  type Session,
  type Command,
  type Cap,
  type RequestOf,
  type User,
} from '@ea/domain'
export const useStore = defineStore('workspace', () => {
  const session = ref<Session>({ user: null, demo: false, profiles: [] })
  const workspace = shallowRef<Workspace>({
    lines: [],
    models: [],
    catalog: [],
    baselines: [],
    rules: [],
    today: '',
  })
  const ready = ref(false),
    busy = ref(false),
    loading = ref(false)
  const can = (c: Cap) => !!session.value.user?.caps.includes(c)
  const categories = computed(() => workspace.value.rules.filter((r) => r.current))
  function ruleFor(l: Workspace['lines'][number]) {
    const rule = workspace.value.rules.find((r) => r.category === l.category && r.revision === l.rule)
    if (!rule) throw Error('找不到本单类别版本，请刷新工作台')
    return rule
  }
  const staff = computed(
    () => can('orders') || can('tech') || can('build') || can('report') || can('archive'),
  )
  function tasks(l: Workspace['lines'][number]) {
    if (!l.quantity || l.archivedAt) return []
    const p = l.progress
      .filter((step) => step.missing.length)
      .map((step) => step.name + ' · ' + step.missing.join('、'))
    if (
      l.devices.some(
        (d) => !d.voided && d.check !== '通过' && l.batches.find((b) => b.id === d.batchId)?.result?.passed,
      )
    )
      p.push('贴码 · 待核验')
    if (
      l.batches.some(
        (b) => b.result && !b.result.passed && l.devices.some((d) => d.batchId === b.id && !d.voided),
      )
    )
      p.push('测试 · 待复测')
    if (can('archive') && l.done === l.total) p.push('归档 · 待确认')
    return p
  }
  const workCount = computed(() => workspace.value.lines.filter((l) => tasks(l).length).length)
  const start = computed(() => (staff.value ? '/orders' : can('trace') ? '/devices' : '/users'))
  async function load() {
    if (!session.value.user) return
    loading.value = true
    try {
      workspace.value = await api('workspace', {})
    } finally {
      loading.value = false
    }
  }
  async function boot() {
    try {
      session.value = await api('session', {})
      if (session.value.demo && !session.value.user && !sessionStorage.getItem('signedOut'))
        session.value.user = await api('demoLogin', { login: 'demo' })
      await load()
    } finally {
      ready.value = true
    }
  }
  function enter(user: User) {
    sessionStorage.removeItem('signedOut')
    session.value.user = user
    location.hash = '#' + start.value
    location.reload()
  }
  async function signout() {
    await api('logout', {})
    sessionStorage.setItem('signedOut', '1')
    location.hash = ''
    location.reload()
  }
  async function submit<K extends Command>(key: K, body: RequestOf<K>, message = '已保存') {
    if (busy.value) throw Error('请等待当前操作完成')
    busy.value = true
    try {
      const result = await api(key, body)
      await load()
      if (message) ElMessage.success(message)
      return result
    } finally {
      busy.value = false
    }
  }
  return {
    categories,
    ruleFor,
    tasks,
    workCount,
    session,
    workspace,
    ready,
    busy,
    loading,
    load,
    boot,
    enter,
    signout,
    submit,
    can,
    staff,
    start,
  }
})
