<script setup lang="ts">
import { fileUrl, type Line } from '@ea/domain'
import { FileImage, FileText, ExternalLink } from 'lucide-vue-next'
defineProps<{ docs: Line['docs'] }>()
</script>
<template>
  <div class="docs-list">
    <article v-for="doc in docs" :key="doc.id">
      <div class="filemark" :class="doc.files[0].mime === 'application/pdf' ? 'red' : 'blue'">
        <component :is="doc.files[0].mime === 'application/pdf' ? FileText : FileImage" :size="20" />
      </div>
      <div>
        <b>{{ doc.name }}</b>
        <p>{{ doc.purpose }} · {{ doc.edition }} · {{ doc.visibility }}</p>
      </div>
      <div class="fill" />
      <a
        v-for="(file, i) in doc.files"
        :key="file.id"
        :href="fileUrl(file.id)"
        class="link"
        target="_blank"
        rel="noopener"
        :title="file.name"
      >
        查看{{ doc.files.length > 1 ? i + 1 : '' }}
        <ExternalLink :size="14" />
      </a>
    </article>
    <div v-if="!docs.length" class="no-data">暂无可查资料</div>
  </div>
</template>
