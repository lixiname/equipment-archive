<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { Plus } from 'lucide-vue-next'
import { api, roles, type Person, type RequestOf } from '@ea/domain'
import { useStore } from '../store'
const s = useStore(),
  list = ref<Person[]>([]),
  form = ref<RequestOf<'saveUser'>>()
async function load() {
  list.value = await api('users', {})
}
onMounted(load)
function edit(p?: Person) {
  form.value = {
    id: p?.id ?? null,
    login: p?.login ?? '',
    version: p?.version ?? 0,
    name: p?.name ?? '',
    password: '',
    roles: p?.roles.slice() ?? [],
    enabled: p?.enabled ?? true,
  }
}
async function save() {
  if (!form.value) return
  if (!form.value.roles.length || !form.value.name.trim()) throw Error('请填写姓名并分配角色')
  if (!/^[a-zA-Z0-9_.-]{2,40}$/.test(form.value.login))
    throw Error('账号为 2 至 40 位字母、数字、点、下划线或短横线')
  await s.submit('saveUser', form.value, '账号与授权已更新')
  form.value = undefined
  await load()
}
</script>
<template>
  <div class="page-title">
    <h1>用户与权限</h1>
    <div class="fill" />
    <el-button type="primary" @click="edit()">
      <Plus :size="16" />
      新建用户
    </el-button>
  </div>
  <div class="panel grid-panel">
    <table class="data">
      <thead>
        <tr>
          <th>用户</th>
          <th>登录账号</th>
          <th>角色与授权</th>
          <th>状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in list" :key="p.id">
          <td>{{ p.name }}</td>
          <td>{{ p.login }}</td>
          <td class="wrap">
            <span class="tag" v-for="role in p.roles" :key="role">{{ roles[role] }}</span>
          </td>
          <td>
            <span class="badge" :class="p.enabled ? 'green' : 'gray'">
              {{ p.enabled ? '启用' : '停用' }}
            </span>
          </td>
          <td>
            <span class="sub" v-if="p.demo">演示账号</span>
            <span v-else-if="s.session.user?.id === p.id" class="sub">当前账号</span>
            <button v-else class="link" @click="edit(p)">编辑权限</button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <el-dialog :model-value="!!form" @close="form = undefined" title="账号与授权" width="550px">
    <el-form v-if="form" label-position="top">
      <div class="grid two">
        <el-form-item label="登录账号">
          <el-input v-model="form.login" :disabled="!!form.id" />
        </el-form-item>
        <el-form-item label="姓名"><el-input v-model="form.name" /></el-form-item>
      </div>
      <el-form-item label="登录密码">
        <el-input
          type="password"
          v-model="form.password"
          show-password
          autocomplete="new-password"
          :placeholder="form.id ? '留空保留原密码' : '至少 10 位'"
        />
      </el-form-item>
      <el-checkbox-group v-model="form.roles" class="checks">
        <el-checkbox v-for="(name, k) in roles" :key="k" :value="k">{{ name }}</el-checkbox>
      </el-checkbox-group>
      <p class="notice">研发归档授权仅分配给研发部，需同时勾选技术角色。销售查询已包含售后查询范围。</p>
      <el-switch v-model="form.enabled" active-text="账号启用" />
    </el-form>
    <template #footer>
      <el-button @click="form = undefined">取消</el-button>
      <el-button type="primary" :loading="s.busy" @click="save">保存授权</el-button>
    </template>
  </el-dialog>
</template>
