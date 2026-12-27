<template>
  <main class="space-app">
    <header class="app-header">
      <div class="brand-block">
        <div class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M3.5 7.4A2.4 2.4 0 0 1 5.9 5h4.2l2 2.2h6A2.4 2.4 0 0 1 20.5 9.6v8.5a2.4 2.4 0 0 1-2.4 2.4H5.9a2.4 2.4 0 0 1-2.4-2.4V7.4Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
            <path d="M3.8 10.2h16.4" stroke="currentColor" stroke-width="1.7" />
          </svg>
        </div>
        <div>
          <p class="eyebrow">LOCAL CONTAINER</p>
          <h1>容器空间</h1>
        </div>
      </div>
      <div class="header-actions">
        <button class="button button-secondary" aria-label="重新扫描" :disabled="scanRunning" @click="refreshScan">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.7-3L3.5 10M3.5 10V5.4M3.5 10H8M4 13a8 8 0 0 0 14.7 3l1.8-2M20.5 14v4.6M20.5 14H16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
          <span>{{ scanRunning ? '正在扫描' : '重新扫描' }}</span>
        </button>
        <button class="button button-primary" aria-label="打开回收站" :disabled="scanRunning || !scanStatus || scanStatus.state === 'failed'" @click="openTrash">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M9 7V4.8h6V7m3 0-.8 12.2H6.8L6 7m4 3v5m4-5v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
          <span>回收站</span>
          <span v-if="trashCount" class="button-count">{{ trashCount }}</span>
        </button>
      </div>
    </header>

    <section v-if="!scanStatus && !scanRunning" class="welcome-panel">
      <div class="welcome-icon" aria-hidden="true">
        <svg viewBox="0 0 72 72" fill="none"><rect x="8" y="8" width="56" height="56" rx="18" fill="currentColor" opacity=".09"/><path d="M20 27a3 3 0 0 1 3-3h10l5 5h11a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H23a3 3 0 0 1-3-3V27Z" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M20.5 34h31" stroke="currentColor" stroke-width="2.2"/></svg>
      </div>
      <div class="welcome-copy">
        <p class="eyebrow">FILE SPACE OVERVIEW</p>
        <h2>先扫描，再看空间分布</h2>
        <p>扫描本地容器内可访问的文件，默认跳过 <code>/proc</code>、<code>/sys</code>、<code>/dev</code> 和本插件回收站。</p>
      </div>
      <div class="scan-form">
        <label for="root-path">扫描根目录</label>
        <div class="scan-input-row">
          <input id="root-path" v-model.trim="rootPath" autocomplete="off" spellcheck="false" aria-describedby="scan-note" @keydown.enter="startScan" />
          <button class="button button-primary start-button" :disabled="!rootPath || scanRunning" @click="startScan">开始扫描</button>
        </div>
        <p id="scan-note" class="field-note">只扫描容器文件系统；不会读取文件内容。扫描遇到权限问题会记录为不完整结果。</p>
      </div>
    </section>

    <template v-if="scanStatus">
      <section class="scan-state" aria-live="polite">
        <div class="scan-state-copy">
          <span class="status-dot" :class="scanRunning ? 'is-running' : scanStatus.state === 'failed' ? 'is-error' : 'is-done'"></span>
          <div>
            <strong>{{ statusLabel }}</strong>
            <p>{{ scanStatus.progress.currentPath || scanStatus.rootPath }}</p>
          </div>
        </div>
        <div class="scan-progress-wrap">
          <div class="scan-progress-track"><span :style="{ width: progressWidth }"></span></div>
          <span class="progress-label">{{ compactNumber(scanStatus.progress.scannedEntries) }} 项</span>
        </div>
        <button v-if="scanRunning" class="button button-quiet" @click="cancelScan">取消扫描</button>
      </section>

      <section v-if="scanStatus.state === 'completed' || scanStatus.state === 'cancelled'" class="summary-grid">
        <article class="summary-card summary-primary">
          <span class="summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M4 18.5V5.7M4 18.5h16M7.5 15v-4m4 4V7m4 8v-6m4 6V4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg></span>
          <div><span class="summary-label">文件大小总计</span><strong>{{ formatBytes(scanStatus.progress.logicalBytes) }}</strong><small>按文件内容字节数累计</small></div>
        </article>
        <article class="summary-card">
          <span class="summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="14" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M7 9h10M7 12h7M7 15h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg></span>
          <div><span class="summary-label">文件与链接</span><strong>{{ formatCount(scanStatus.progress.fileCount) }}</strong><small>目录 {{ formatCount(scanStatus.progress.directoryCount) }} 个</small></div>
        </article>
        <article class="summary-card">
          <span class="summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="14" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M8 9.5h8M8 14.5h8M10 7.5v4m4 1v4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg></span>
          <div><span class="summary-label">块占用估算</span><strong>{{ formatBytes(scanStatus.progress.allocatedBytes) }}</strong><small>回退估算 {{ formatCount(scanStatus.progress.allocationFallbackCount) }} 项；硬链接按路径累计</small></div>
        </article>
        <article class="summary-card" :class="scanStatus.progress.errorCount ? 'summary-warning' : ''">
          <span class="summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3.7 21 19H3L12 3.7Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 9v4.5m0 2.4v.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg></span>
          <div><span class="summary-label">扫描异常</span><strong>{{ formatCount(scanStatus.progress.errorCount) }}</strong><small>{{ scanStatus.incomplete ? '结果可能不完整' : '当前范围可完整读取' }}</small></div>
        </article>
      </section>

      <div v-if="scanStatus.state === 'completed' || scanStatus.state === 'cancelled'" class="work-area">
        <section class="main-column">
          <div class="section-heading">
            <div>
              <p class="eyebrow">SPACE MAP</p>
              <h2>空间分布</h2>
            </div>
            <div class="map-tools">
              <span class="map-legend"><span class="legend-dot" aria-hidden="true"></span>面积代表文件大小</span>
              <button class="icon-button" aria-label="返回扫描根目录" title="返回扫描根目录" :disabled="currentPath === scanStatus.rootPath" @click="loadDirectory(scanStatus.rootPath)">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5M6.5 10v9h11v-9M10 19v-5h4v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
            </div>
          </div>
          <nav class="breadcrumbs" aria-label="当前目录">
            <button v-for="(crumb, index) in breadcrumbs" :key="crumb.path" class="crumb" :class="{ 'crumb-current': index === breadcrumbs.length - 1 }" :aria-current="index === breadcrumbs.length - 1 ? 'location' : undefined" @click="loadDirectory(crumb.path)">{{ crumb.label }}</button>
          </nav>
          <div class="map-card">
            <div v-if="mapCells.length" class="treemap-frame">
              <svg class="treemap" viewBox="0 0 960 320" role="group" aria-label="当前目录文件大小分布">
                <g v-for="cell in mapCells" :key="cell.key" :class="['treemap-cell', `category-${cell.category}`]" :transform="`translate(${cell.x}, ${cell.y})`" :tabindex="cell.isOther ? -1 : 0" :role="cell.isOther ? 'img' : 'button'" :aria-label="cell.isOther ? `${cell.name}，${formatBytes(cell.size)}` : `${cell.name}，${formatBytes(cell.size)}，${cell.purpose}`" @click="!cell.isOther && selectEntry(cell.entry)" @keydown.enter="!cell.isOther && selectEntry(cell.entry)">
                  <rect :width="Math.max(0, cell.width - 3)" :height="Math.max(0, cell.height - 3)" rx="8" />
                  <text v-if="cell.width > 75 && cell.height > 28" x="12" y="22" class="map-label">{{ truncate(cell.name, 26) }}</text>
                  <text v-if="cell.width > 75 && cell.height > 48" x="12" y="42" class="map-size">{{ formatBytes(cell.size) }}</text>
                  <title>{{ cell.name }} · {{ formatBytes(cell.size) }}</title>
                </g>
              </svg>
            </div>
            <div v-else class="map-empty">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5.5h7l2 2h7v11H4v-13Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M7.5 12h9m-9 3h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
              <strong>这个目录暂时没有可显示的项目</strong>
              <span>文件列表仍可用于查看零字节文件或继续浏览目录。</span>
            </div>
            <p v-if="mapOtherCount" class="map-footnote">图中已合并 {{ formatCount(mapOtherCount) }} 个较小项目；完整项目仍在下方列表中。</p>
          </div>

          <div class="list-heading">
            <div>
              <p class="eyebrow">FILE INDEX</p>
              <h2>{{ searchQuery ? '搜索结果' : '文件与目录' }}</h2>
            </div>
            <div class="list-controls">
              <label class="search-box">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.4" stroke="currentColor" stroke-width="1.7"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
                <span class="visually-hidden">搜索文件名或路径</span>
                <input v-model="searchQuery" type="search" placeholder="搜索文件名或路径" autocomplete="off" />
              </label>
              <label class="sort-select"><span class="visually-hidden">排序方式</span><select v-model="sortBy"><option value="size">按大小</option><option value="allocated">按块占用</option><option value="name">按名称</option><option value="modified">按修改时间</option></select></label>
            </div>
          </div>
          <div class="file-list" aria-label="文件列表">
            <button v-for="item in visibleItems" :key="item.path" class="file-row" :class="{ 'file-row-selected': selected?.path === item.path }" @click="selectEntry(item)">
              <span class="file-type-icon" :class="`category-${item.category}`" aria-hidden="true">
                <svg v-if="item.kind === 'directory'" viewBox="0 0 24 24" fill="none"><path d="M3.5 7.4A2.4 2.4 0 0 1 5.9 5h4.2l2 2.2h6a2.4 2.4 0 0 1 2.4 2.4v8.5a2.4 2.4 0 0 1-2.4 2.4H5.9a2.4 2.4 0 0 1-2.4-2.4V7.4Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" /></svg>
                <svg v-else-if="item.kind === 'symlink'" viewBox="0 0 24 24" fill="none"><path d="M9.5 14.5 14.5 9.5m-7 2.5H6a3 3 0 0 1 0-6h4m4 12h4a3 3 0 0 0 0-6h-1.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
                <svg v-else viewBox="0 0 24 24" fill="none"><path d="M6 3.8h8l4 4v12.4H6V3.8Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 4v4h4M9 13h6m-6 3h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
              </span>
              <span class="file-primary"><strong>{{ item.name }}</strong><small>{{ item.path }}</small></span>
              <span class="file-purpose">{{ categoryLabel(item.category) }}</span>
              <span class="file-size">{{ formatBytes(item.size) }}</span>
              <span class="row-chevron" aria-hidden="true">›</span>
            </button>
            <p v-if="!visibleItems.length && !loadingItems" class="list-empty">{{ searchQuery ? '没有匹配的文件。' : '目录为空。' }}</p>
            <div v-if="listHasMore && !searchQuery" class="load-more-wrap"><button class="button button-secondary" :disabled="loadingItems" @click="loadMore">{{ loadingItems ? '加载中…' : `加载更多（${formatCount(listTotal - visibleItems.length)} 项）` }}</button></div>
            <div v-if="searchHasMore && searchQuery" class="load-more-wrap"><button class="button button-secondary" :disabled="loadingItems" @click="loadMoreSearch">{{ loadingItems ? '加载中…' : `加载更多（${formatCount(searchTotal - visibleItems.length)} 项）` }}</button></div>
            <p class="list-count">{{ searchQuery ? `匹配 ${formatCount(searchTotal)} 项` : `当前目录 ${formatCount(listTotal)} 项` }}</p>
          </div>
        </section>

        <aside class="detail-column" aria-label="所选文件详情">
          <template v-if="selected">
            <div class="detail-header">
              <div class="detail-icon" :class="`category-${selected.category}`" aria-hidden="true">
                <svg v-if="selected.kind === 'directory'" viewBox="0 0 24 24" fill="none"><path d="M3.5 7.4A2.4 2.4 0 0 1 5.9 5h4.2l2 2.2h6a2.4 2.4 0 0 1 2.4 2.4v8.5a2.4 2.4 0 0 1-2.4 2.4H5.9a2.4 2.4 0 0 1-2.4-2.4V7.4Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" /></svg>
                <svg v-else viewBox="0 0 24 24" fill="none"><path d="M6 3.8h8l4 4v12.4H6V3.8Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 4v4h4M9 13h6m-6 3h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
              </div>
              <div class="detail-title"><p class="eyebrow">{{ selected.kind === 'directory' ? 'DIRECTORY' : selected.kind === 'symlink' ? 'SYMBOLIC LINK' : 'FILE' }}</p><h2>{{ selected.name }}</h2></div>
              <button class="icon-button detail-close" aria-label="关闭详情" @click="selected = null"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg></button>
            </div>
            <p class="detail-path">{{ selected.path }}</p>
            <div class="detail-size-grid">
              <div><span>文件大小</span><strong>{{ formatBytes(selected.size) }}</strong></div>
              <div><span>块占用估算</span><strong>{{ formatBytes(selected.allocatedBytes) }}</strong></div>
            </div>
            <section class="purpose-card">
              <div class="purpose-heading"><span class="purpose-badge">{{ categoryLabel(selected.category) }}</span><span class="offline-badge">本地判断</span></div>
              <p>{{ selected.purpose }}</p>
              <small>依据名称、路径和扩展名推测；未读取文件内容。</small>
            </section>
            <section v-if="preview" class="preview-card">
              <div class="preview-heading"><strong>文本预览</strong><button class="text-button" @click="preview = null">收起</button></div>
              <p v-if="preview.binary" class="preview-message">这是二进制文件，未显示内容。</p>
              <pre v-else>{{ preview.text || '文件为空。' }}</pre>
              <small v-if="preview.truncated">仅显示前 16 KiB。</small>
            </section>
            <button v-else-if="selected.kind === 'file' && !selected.protected" class="button button-secondary preview-button" :disabled="previewLoading" @click="loadPreview">{{ previewLoading ? '正在读取…' : '按需预览文本内容' }}</button>
            <p v-else-if="selected.protected" class="protected-note">系统或插件目录受保护，只能查看元数据。</p>
            <div class="detail-actions">
              <button v-if="selected.kind === 'directory'" class="button button-secondary" @click="loadDirectory(selected.path)">打开目录</button>
              <button class="button button-secondary" :disabled="selected.protected" @click="openRename">重命名</button>
              <button class="button button-secondary" :disabled="selected.protected" @click="openMove">移动</button>
              <button class="button button-danger" :disabled="selected.protected" @click="askTrash">移入回收站</button>
            </div>
            <p class="detail-footnote">删除先移至原目录旁的隐藏回收站，不立即释放空间。系统目录、插件数据和当前插件目录不可修改。</p>
          </template>
          <div v-else class="detail-placeholder">
            <svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="5" y="5" width="38" height="38" rx="12" stroke="currentColor" stroke-width="1.5"/><path d="M16 18h16M16 24h11M16 30h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
            <strong>选择文件或目录</strong>
            <span>这里会显示大小、路径和本地用途判断。</span>
          </div>
        </aside>
      </div>
    </template>

    <div v-if="dialog" class="dialog-backdrop" @click.self="closeDialog">
      <section class="dialog-panel" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <div class="dialog-heading"><div><p class="eyebrow">{{ dialogEyebrow }}</p><h2 id="dialog-title">{{ dialogTitle }}</h2></div><button class="icon-button" aria-label="关闭对话框" @click="closeDialog"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg></button></div>
        <p class="dialog-body">{{ dialogMessage }}</p>
        <label v-if="dialogMode === 'rename' || dialogMode === 'move'" class="dialog-field"><span>{{ dialogMode === 'rename' ? '新名称' : '目标绝对路径' }}</span><input ref="dialogInput" v-model.trim="dialogValue" :placeholder="dialogMode === 'rename' ? '输入新名称' : '/path/to/destination'" autocomplete="off" spellcheck="false" @keydown.enter="confirmDialog" /></label>
        <label v-if="dialogMode === 'purge'" class="dialog-field"><span>输入“永久删除”以继续</span><input ref="dialogInput" v-model="dialogValue" autocomplete="off" @keydown.enter="confirmDialog" /></label>
        <p v-if="dialogError" class="dialog-error" role="alert">{{ dialogError }}</p>
        <div class="dialog-actions"><button class="button button-secondary" @click="closeDialog">取消</button><button class="button" :class="dialogDanger ? 'button-danger' : 'button-primary'" :disabled="dialogBusy || !dialogReady" @click="confirmDialog">{{ dialogBusy ? '处理中…' : dialogConfirmLabel }}</button></div>
      </section>
    </div>

    <div v-if="toastMessage" class="toast" role="status" aria-live="polite">{{ toastMessage }}</div>

    <section v-if="showTrash" class="trash-overlay" aria-label="回收站">
      <div class="trash-panel">
        <header class="trash-header"><div><p class="eyebrow">RECYCLE BIN</p><h2>回收站</h2><p>项目保留在原文件系统中；恢复会还原到原目录。</p></div><button class="icon-button" aria-label="关闭回收站" @click="showTrash = false"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg></button></header>
        <div v-if="trashLoading" class="trash-loading">正在读取回收项目…</div>
        <div v-else-if="!trashItems.length" class="trash-empty"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M9 7V4.8h6V7m3 0-.8 12.2H6.8L6 7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg><strong>回收站为空</strong><span>移入回收站的项目会显示在这里。</span></div>
        <div v-else class="trash-list">
          <article v-for="item in trashItems" :key="item.id" class="trash-row">
            <span class="trash-item-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M6 3.8h8l4 4v12.4H6V3.8Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 4v4h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg></span>
            <div class="trash-item-main"><strong>{{ item.name }}</strong><small>{{ item.originalPath }}</small></div>
            <span class="trash-item-size">{{ formatBytes(item.size) }}</span>
            <div class="trash-row-actions"><button class="text-button" @click="askRestore(item)">恢复</button><button class="text-button danger-text" @click="askPurge(item)">永久删除</button></div>
          </article>
        </div>
      </div>
    </section>

    <p v-if="globalError" class="global-error" role="alert">{{ globalError }}<button class="text-button" @click="globalError = ''">关闭</button></p>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

type Kind = 'directory' | 'file' | 'symlink';
interface Entry {
  path: string;
  parentPath: string | null;
  name: string;
  kind: Kind;
  size: number;
  allocatedBytes: number;
  allocationKnown: boolean;
  modifiedAt: number;
  category: string;
  purpose: string;
  protected: boolean;
}
interface Progress {
  scannedEntries: number;
  fileCount: number;
  directoryCount: number;
  logicalBytes: number;
  allocatedBytes: number;
  allocationFallbackCount: number;
  errorCount: number;
  skippedCount: number;
  currentPath: string;
}
interface ScanStatus {
  jobId: string;
  rootPath: string;
  state: 'running' | 'completed' | 'cancelled' | 'failed';
  startedAt: number;
  completedAt: number | null;
  error: string | null;
  incomplete: boolean;
  progress: Progress;
  errors: string[];
}
interface ListResult {
  items: Entry[];
  total: number;
  offset: number;
  limit: number;
  nextOffset: number | null;
}
interface OverviewResult {
  items: Entry[];
  total: number;
  otherCount: number;
  otherBytes: number;
  otherAllocatedBytes: number;
}
interface PreviewResult {
  path: string;
  size: number;
  truncated: boolean;
  binary: boolean;
  text: string;
  category: string;
  purpose: string;
}
interface TrashItem {
  id: string;
  name: string;
  kind: Kind;
  size: number;
  allocatedBytes: number;
  deletedAt: number;
  originalPath: string;
}
interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface MapCell extends Rect {
  key: string;
  name: string;
  size: number;
  category: string;
  purpose: string;
  isOther: boolean;
  entry: Entry | null;
}

type DialogMode = 'rename' | 'move' | 'trash' | 'restore' | 'purge' | null;

const rootPath = ref('/');
const currentPath = ref('/');
const scanStatus = ref<ScanStatus | null>(null);
const scanRunning = computed(() => scanStatus.value?.state === 'running');
const items = ref<Entry[]>([]);
const listTotal = ref(0);
const listOffset = ref(0);
const listHasMore = ref(false);
const loadingItems = ref(false);
const sortBy = ref('size');
const searchQuery = ref('');
const searchResults = ref<Entry[]>([]);
const searchTotal = ref(0);
const searchOffset = ref(0);
const searchHasMore = ref(false);
const overview = ref<OverviewResult | null>(null);
const selected = ref<Entry | null>(null);
const preview = ref<PreviewResult | null>(null);
const previewLoading = ref(false);
const showTrash = ref(false);
const trashLoading = ref(false);
const trashItems = ref<TrashItem[]>([]);
const dialog = ref(false);
const dialogMode = ref<DialogMode>(null);
const dialogValue = ref('');
const dialogMessage = ref('');
const dialogError = ref('');
const dialogBusy = ref(false);
const dialogInput = ref<HTMLInputElement | null>(null);
const dialogEntry = ref<Entry | null>(null);
const dialogTrashItem = ref<TrashItem | null>(null);
const toastMessage = ref('');
const globalError = ref('');
const pollingTimer = ref<number | null>(null);
const searchTimer = ref<number | null>(null);
let pollBusy = false;
let toastTimer: number | null = null;

const visibleItems = computed(() => searchQuery.value ? searchResults.value : items.value);
const statusLabel = computed(() => {
  if (scanStatus.value?.state === 'running') return '正在建立空间索引';
  if (scanStatus.value?.state === 'completed') return scanStatus.value.incomplete ? '扫描完成，部分路径不可读' : '扫描完成';
  if (scanStatus.value?.state === 'cancelled') return '扫描已取消，显示部分结果';
  return scanStatus.value?.error || '扫描失败';
});
const progressWidth = computed(() => {
  if (scanStatus.value?.state !== 'running') return scanStatus.value?.state === 'failed' ? '0%' : '100%';
  const count = scanStatus.value.progress.scannedEntries;
  return `${Math.min(92, 12 + Math.log10(count + 1) * 18)}%`;
});
const mapOtherCount = computed(() => overview.value?.otherCount ?? 0);
const trashCount = computed(() => trashItems.value.length);
const breadcrumbs = computed(() => {
  if (!scanStatus.value) return [];
  const root = scanStatus.value.rootPath;
  const target = currentPath.value;
  const segments = target === root ? [] : target.slice(root.length).split('/').filter(Boolean);
  const result = [{ path: root, label: root === '/' ? '容器根目录' : pathLabel(root) }];
  let current = root;
  for (const segment of segments) {
    current = current === '/' ? `/${segment}` : `${current}/${segment}`;
    result.push({ path: current, label: segment });
  }
  return result;
});

function pathLabel(value: string): string {
  return value.split('/').filter(Boolean).at(-1) || value;
}

function compactNumber(value: number): string {
  return new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

function formatCount(value: number): string {
  return new Intl.NumberFormat('zh-CN').format(value);
}

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  const amount = value / 1024 ** index;
  return `${amount.toLocaleString('zh-CN', { maximumFractionDigits: index === 0 ? 0 : 1 })} ${units[index]}`;
}

function categoryLabel(category: string): string {
  const labels: Record<string, string> = {
    source: '源代码', config: '配置', document: '文档', package: '构建产物', archive: '归档', image: '图片', audio: '音频', video: '视频', database: '数据库', logs: '日志', cache: '缓存', dependency: '依赖目录', build: '构建目录', repository: '版本数据', folder: '目录', link: '符号链接', other: '其他'
  };
  return labels[category] || '其他';
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

async function invoke<T>(handler: string, args: Record<string, unknown> = {}): Promise<T> {
  return await aicode.invoke(handler, args) as T;
}

function notify(message: string): void {
  toastMessage.value = message;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastMessage.value = ''; }, 2600);
}

function stopPolling(): void {
  if (pollingTimer.value !== null) window.clearInterval(pollingTimer.value);
  pollingTimer.value = null;
}

async function loadCurrentJob(): Promise<void> {
  try {
    const current = await invoke<ScanStatus | null>('ui.scan.current');
    if (!current) return;
    scanStatus.value = current;
    rootPath.value = current.rootPath;
    if (current.state === 'running') startPolling(current.jobId);
    else if (current.state === 'completed' || current.state === 'cancelled') await loadDirectory(current.rootPath);
  } catch {
    scanStatus.value = null;
  }
}

async function startScan(): Promise<void> {
  globalError.value = '';
  const requested = rootPath.value.trim() || '/';
  try {
    stopPolling();
    selected.value = null;
    preview.value = null;
    items.value = [];
    overview.value = null;
    const started = await invoke<{ jobId: string; rootPath: string }>('ui.scan.start', { rootPath: requested });
    rootPath.value = started.rootPath;
    currentPath.value = started.rootPath;
    scanStatus.value = {
      jobId: started.jobId,
      rootPath: started.rootPath,
      state: 'running',
      startedAt: Date.now(),
      completedAt: null,
      error: null,
      incomplete: false,
      progress: { scannedEntries: 0, fileCount: 0, directoryCount: 0, logicalBytes: 0, allocatedBytes: 0, allocationFallbackCount: 0, errorCount: 0, skippedCount: 0, currentPath: started.rootPath },
      errors: []
    };
    startPolling(started.jobId);
  } catch (error) {
    globalError.value = error instanceof Error ? error.message : String(error);
  }
}

function startPolling(jobId: string): void {
  stopPolling();
  const poll = async (): Promise<void> => {
    if (pollBusy) return;
    pollBusy = true;
    try {
      const status = await invoke<ScanStatus>('ui.scan.status', { jobId });
      scanStatus.value = status;
      if (status.state !== 'running') {
        stopPolling();
        if (status.state === 'completed' || status.state === 'cancelled') {
          await loadDirectory(status.rootPath);
          if (showTrash.value) await loadTrash();
        } else globalError.value = status.error || '扫描失败。';
      }
    } catch (error) {
      stopPolling();
      globalError.value = error instanceof Error ? error.message : String(error);
    } finally {
      pollBusy = false;
    }
  };
  void poll();
  pollingTimer.value = window.setInterval(() => { void poll(); }, 900);
}

async function cancelScan(): Promise<void> {
  if (!scanStatus.value) return;
  try {
    await invoke('ui.scan.cancel', { jobId: scanStatus.value.jobId });
    notify('已请求取消扫描。');
  } catch (error) {
    globalError.value = error instanceof Error ? error.message : String(error);
  }
}

async function refreshScan(): Promise<void> {
  await startScan();
}

async function loadDirectory(directoryPath: string): Promise<void> {
  if (!scanStatus.value || scanStatus.value.state === 'running') return;
  loadingItems.value = true;
  currentPath.value = directoryPath;
  searchQuery.value = '';
  selected.value = null;
  preview.value = null;
  try {
    const [list, map] = await Promise.all([
      invoke<ListResult>('ui.scan.list', { jobId: scanStatus.value.jobId, directoryPath, offset: 0, limit: 100, sortBy: sortBy.value }),
      invoke<OverviewResult>('ui.scan.overview', { jobId: scanStatus.value.jobId, directoryPath, limit: 64 })
    ]);
    items.value = list.items;
    listTotal.value = list.total;
    listOffset.value = list.items.length;
    listHasMore.value = list.nextOffset !== null;
    overview.value = map;
  } catch (error) {
    globalError.value = error instanceof Error ? error.message : String(error);
  } finally {
    loadingItems.value = false;
  }
}

async function loadItems(): Promise<void> {
  if (!scanStatus.value || searchQuery.value) return;
  await loadDirectory(currentPath.value);
}

async function loadMore(): Promise<void> {
  if (!scanStatus.value || loadingItems.value || searchQuery.value) return;
  loadingItems.value = true;
  try {
    const result = await invoke<ListResult>('ui.scan.list', { jobId: scanStatus.value.jobId, directoryPath: currentPath.value, offset: listOffset.value, limit: 100, sortBy: sortBy.value });
    items.value = [...items.value, ...result.items];
    listOffset.value += result.items.length;
    listHasMore.value = result.nextOffset !== null;
  } catch (error) {
    globalError.value = error instanceof Error ? error.message : String(error);
  } finally {
    loadingItems.value = false;
  }
}

async function loadMoreSearch(): Promise<void> {
  if (!scanStatus.value || loadingItems.value || !searchQuery.value.trim()) return;
  loadingItems.value = true;
  try {
    const result = await invoke<ListResult>('ui.scan.search', { jobId: scanStatus.value.jobId, query: searchQuery.value, offset: searchOffset.value, limit: 100, sortBy: sortBy.value });
    searchResults.value = [...searchResults.value, ...result.items];
    searchOffset.value += result.items.length;
    searchHasMore.value = result.nextOffset !== null;
  } catch (error) {
    globalError.value = error instanceof Error ? error.message : String(error);
  } finally {
    loadingItems.value = false;
  }
}

async function performSearch(query: string): Promise<void> {
  if (!scanStatus.value || !query.trim()) {
    searchResults.value = [];
    searchTotal.value = 0;
    return;
  }
  loadingItems.value = true;
  try {
    const result = await invoke<ListResult>('ui.scan.search', { jobId: scanStatus.value.jobId, query, offset: 0, limit: 100, sortBy: sortBy.value });
    searchResults.value = result.items;
    searchTotal.value = result.total;
    searchOffset.value = result.items.length;
    searchHasMore.value = result.nextOffset !== null;
  } catch (error) {
    globalError.value = error instanceof Error ? error.message : String(error);
  } finally {
    loadingItems.value = false;
  }
}

watch(searchQuery, (value) => {
  if (searchTimer.value !== null) window.clearTimeout(searchTimer.value);
  searchResults.value = [];
  searchTotal.value = 0;
  searchOffset.value = 0;
  searchHasMore.value = false;
  if (!value.trim()) return;
  searchTimer.value = window.setTimeout(() => { void performSearch(value); }, 220);
});

watch(sortBy, () => {
  if (searchQuery.value.trim()) void performSearch(searchQuery.value);
  else void loadItems();
});

function selectEntry(entry: Entry | null): void {
  if (!entry) return;
  selected.value = entry;
  preview.value = null;
}

async function loadPreview(): Promise<void> {
  if (!selected.value) return;
  previewLoading.value = true;
  try {
    preview.value = await invoke<PreviewResult>('ui.files.preview', { path: selected.value.path });
  } catch (error) {
    globalError.value = error instanceof Error ? error.message : String(error);
  } finally {
    previewLoading.value = false;
  }
}

function showDialog(mode: Exclude<DialogMode, null>, entry: Entry | null, message: string, value = ''): void {
  dialogMode.value = mode;
  dialogEntry.value = entry;
  dialogTrashItem.value = null;
  dialogValue.value = value;
  dialogMessage.value = message;
  dialogError.value = '';
  dialog.value = true;
  void nextTick(() => dialogInput.value?.focus());
}

function openRename(): void {
  if (!selected.value) return;
  showDialog('rename', selected.value, `将“${selected.value.path}”重命名。`, selected.value.name);
}

function openMove(): void {
  if (!selected.value) return;
  showDialog('move', selected.value, `输入目标绝对路径。跨文件系统移动可能失败，失败时源文件会保留。`, selected.value.path);
}

function askTrash(): void {
  if (!selected.value) return;
  showDialog('trash', selected.value, `将“${selected.value.path}”移入同一文件系统中的隐藏回收站。此操作可恢复，但不会立即释放空间。`);
}

function askRestore(item: TrashItem): void {
  dialogMode.value = 'restore';
  dialogEntry.value = null;
  dialogTrashItem.value = item;
  dialogValue.value = '';
  dialogMessage.value = `将“${item.originalPath}”恢复到原目录。若原路径已被占用，恢复会失败且回收项保留。`;
  dialogError.value = '';
  dialog.value = true;
}

function askPurge(item: TrashItem): void {
  dialogMode.value = 'purge';
  dialogEntry.value = null;
  dialogTrashItem.value = item;
  dialogValue.value = '';
  dialogMessage.value = `永久删除“${item.originalPath}”（${formatBytes(item.size)}）。该操作不可恢复。`;
  dialogError.value = '';
  dialog.value = true;
  void nextTick(() => dialogInput.value?.focus());
}

const dialogEyebrow = computed(() => ({ rename: 'RENAME', move: 'MOVE', trash: 'RECYCLE', restore: 'RESTORE', purge: 'PERMANENT DELETE' }[dialogMode.value || 'trash']));
const dialogTitle = computed(() => ({ rename: '重命名', move: '移动项目', trash: '移入回收站？', restore: '恢复项目？', purge: '永久删除？' }[dialogMode.value || 'trash']));
const dialogConfirmLabel = computed(() => ({ rename: '保存名称', move: '移动', trash: '移入回收站', restore: '恢复', purge: '永久删除' }[dialogMode.value || 'trash']));
const dialogDanger = computed(() => dialogMode.value === 'purge' || dialogMode.value === 'trash');
const dialogReady = computed(() => {
  if (dialogMode.value === 'rename') return Boolean(dialogValue.value.trim());
  if (dialogMode.value === 'move') return Boolean(dialogValue.value.trim());
  if (dialogMode.value === 'purge') return dialogValue.value.trim() === '永久删除';
  return true;
});

function closeDialog(): void {
  if (dialogBusy.value) return;
  dialog.value = false;
  dialogMode.value = null;
  dialogError.value = '';
}

async function confirmDialog(): Promise<void> {
  const mode = dialogMode.value;
  if (!mode || !dialogReady.value || dialogBusy.value) return;
  dialogBusy.value = true;
  dialogError.value = '';
  try {
    if (mode === 'rename' && dialogEntry.value) {
      await invoke('ui.files.rename', { path: dialogEntry.value.path, name: dialogValue.value.trim() });
      notify('已重命名。');
      closeDialog();
      await refreshScan();
      return;
    }
    if (mode === 'move' && dialogEntry.value) {
      await invoke('ui.files.move', { path: dialogEntry.value.path, destinationPath: dialogValue.value.trim() });
      notify('已移动。');
      closeDialog();
      await refreshScan();
      return;
    }
    if (mode === 'trash' && dialogEntry.value) {
      await invoke('ui.files.trash', { path: dialogEntry.value.path });
      notify('已移入回收站。');
      closeDialog();
      await refreshScan();
      return;
    }
    if (mode === 'restore' && dialogTrashItem.value) {
      await invoke('ui.trash.restore', { id: dialogTrashItem.value.id });
      notify('已恢复到原目录。');
      closeDialog();
      await loadTrash();
      await refreshScan();
      return;
    }
    if (mode === 'purge' && dialogTrashItem.value) {
      await invoke('ui.trash.purge', { id: dialogTrashItem.value.id });
      notify('已永久删除。');
      closeDialog();
      await loadTrash();
      await refreshScan();
      return;
    }
  } catch (error) {
    dialogError.value = error instanceof Error ? error.message : String(error);
  } finally {
    dialogBusy.value = false;
  }
}

async function openTrash(): Promise<void> {
  showTrash.value = true;
  await loadTrash();
}

async function loadTrash(): Promise<void> {
  trashLoading.value = true;
  try {
    const result = await invoke<{ items: TrashItem[] }>('ui.trash.list');
    trashItems.value = result.items;
  } catch (error) {
    globalError.value = error instanceof Error ? error.message : String(error);
  } finally {
    trashLoading.value = false;
  }
}

function layoutCells(entries: Entry[], otherCount: number, otherBytes: number, otherAllocatedBytes: number): MapCell[] {
  const candidates: Array<{ key: string; name: string; size: number; category: string; purpose: string; entry: Entry | null; isOther: boolean; weight: number }> = entries.map((entry) => ({
    key: entry.path,
    name: entry.name,
    size: entry.size,
    category: entry.category,
    purpose: entry.purpose,
    entry,
    isOther: false,
    weight: Math.max(entry.size, entry.allocatedBytes, 1)
  }));
  if (otherCount > 0) candidates.push({ key: 'other-items', name: `${formatCount(otherCount)} 个其他项目`, size: otherBytes, category: 'other', purpose: '已在空间总量中计入。', entry: null, isOther: true, weight: Math.max(otherBytes, otherAllocatedBytes, 1) });
  if (!candidates.length) return [];
  candidates.sort((left, right) => right.weight - left.weight);

  const output: MapCell[] = [];
  const divide = (start: number, end: number, x: number, y: number, width: number, height: number): void => {
    const count = end - start;
    if (count <= 0 || width <= 0 || height <= 0) return;
    if (count === 1) {
      const item = candidates[start];
      output.push({ x, y, width, height, key: item.key, name: item.name, size: item.size, category: item.category, purpose: item.purpose, isOther: item.isOther, entry: item.entry });
      return;
    }
    const total = candidates.slice(start, end).reduce((sum, item) => sum + item.weight, 0);
    let accumulated = 0;
    let split = start + 1;
    let bestDifference = Number.POSITIVE_INFINITY;
    for (let index = start; index < end - 1; index += 1) {
      accumulated += candidates[index].weight;
      const difference = Math.abs(total / 2 - accumulated);
      if (difference < bestDifference) {
        bestDifference = difference;
        split = index + 1;
      }
    }
    const firstWeight = candidates.slice(start, split).reduce((sum, item) => sum + item.weight, 0);
    const ratio = Math.max(0.04, Math.min(0.96, firstWeight / Math.max(total, 1)));
    if (width >= height) {
      const firstWidth = width * ratio;
      divide(start, split, x, y, firstWidth, height);
      divide(split, end, x + firstWidth, y, width - firstWidth, height);
    } else {
      const firstHeight = height * ratio;
      divide(start, split, x, y, width, firstHeight);
      divide(split, end, x, y + firstHeight, width, height - firstHeight);
    }
  };
  divide(0, candidates.length, 0, 0, 960, 320);
  return output;
}

const mapCells = computed(() => layoutCells(overview.value?.items ?? [], overview.value?.otherCount ?? 0, overview.value?.otherBytes ?? 0, overview.value?.otherAllocatedBytes ?? 0));

onMounted(() => { void loadCurrentJob(); });
onUnmounted(() => {
  stopPolling();
  if (searchTimer.value !== null) window.clearTimeout(searchTimer.value);
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  if (scanStatus.value?.state === 'running') void invoke('ui.scan.cancel', { jobId: scanStatus.value.jobId }).catch(() => undefined);
});
</script>

<style scoped>
:global(*) { box-sizing: border-box; }
.space-app {
  --space-accent: #0d9488;
  --space-accent-strong: #0f766e;
  --space-orange: #ea580c;
  --space-danger: var(--aicode-error, #dc2626);
  --space-bg: var(--aicode-bg, #f4f7f8);
  --space-surface: var(--aicode-surface, #ffffff);
  --space-text: var(--aicode-on-surface, #14202a);
  --space-muted: color-mix(in srgb, var(--space-text) 62%, var(--space-bg));
  --space-border: color-mix(in srgb, var(--space-text) 13%, transparent);
  --space-radius: 16px;
  min-height: 100dvh;
  padding: clamp(16px, 3vw, 32px);
  color: var(--space-text);
  background: var(--space-bg);
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 15px;
  line-height: 1.5;
}
button, input, select { font: inherit; }
button { cursor: pointer; touch-action: manipulation; }
button:disabled { cursor: not-allowed; opacity: .55; }
button:focus-visible, input:focus-visible, select:focus-visible { outline: 3px solid color-mix(in srgb, var(--space-accent) 68%, white); outline-offset: 2px; }
.app-header, .brand-block, .header-actions, .scan-state, .scan-state-copy, .section-heading, .map-tools, .list-heading, .list-controls, .file-row, .detail-header, .detail-actions, .dialog-heading, .dialog-actions, .trash-header, .trash-row, .trash-row-actions { display: flex; align-items: center; }
.app-header { justify-content: space-between; gap: 18px; margin: 0 auto 24px; max-width: 1480px; }
.brand-block { gap: 13px; }
.brand-mark, .welcome-icon, .summary-icon, .file-type-icon, .detail-icon, .trash-item-icon { display: grid; place-items: center; flex: none; }
.brand-mark { width: 46px; height: 46px; border-radius: 14px; color: var(--space-accent-strong); background: color-mix(in srgb, var(--space-accent) 13%, var(--space-surface)); }
.brand-mark svg { width: 25px; height: 25px; }
.eyebrow { margin: 0 0 3px; color: var(--space-accent-strong); font-size: 10px; font-weight: 750; letter-spacing: .13em; line-height: 1.2; }
h1, h2, p { margin-top: 0; }
h1 { margin: 0; font-size: clamp(22px, 2vw, 28px); letter-spacing: -.035em; line-height: 1.15; }
h2 { margin: 0; font-size: 19px; letter-spacing: -.02em; line-height: 1.3; }
.header-actions { gap: 9px; }
.button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 46px; padding: 0 15px; border: 1px solid transparent; border-radius: 12px; font-size: 14px; font-weight: 650; transition: background-color .16s ease, border-color .16s ease, color .16s ease, opacity .16s ease; }
.button svg { width: 18px; height: 18px; }
.button-primary { color: #fff; background: var(--space-accent-strong); }
.button-primary:hover:not(:disabled) { background: #0b625c; }
.button-secondary { color: var(--space-text); background: var(--space-surface); border-color: var(--space-border); }
.button-secondary:hover:not(:disabled) { border-color: color-mix(in srgb, var(--space-accent) 45%, var(--space-border)); background: color-mix(in srgb, var(--space-accent) 5%, var(--space-surface)); }
.button-quiet { min-height: 40px; color: var(--space-muted); background: transparent; border-color: var(--space-border); }
.button-danger { color: #fff; background: var(--space-danger); }
.button-danger:hover:not(:disabled) { filter: brightness(.92); }
.button-count { display: grid; min-width: 22px; height: 22px; padding: 0 6px; place-items: center; border-radius: 999px; color: var(--space-accent-strong); background: #fff; font-size: 11px; }
.welcome-panel, .summary-card, .map-card, .file-list, .detail-column, .scan-state { border: 1px solid var(--space-border); border-radius: var(--space-radius); background: var(--space-surface); }
.welcome-panel { display: grid; grid-template-columns: 68px 1fr; gap: 18px; max-width: 900px; margin: 7vh auto 0; padding: clamp(22px, 5vw, 48px); }
.welcome-icon { width: 64px; height: 64px; border-radius: 19px; color: var(--space-accent-strong); background: color-mix(in srgb, var(--space-accent) 10%, var(--space-surface)); }
.welcome-icon svg { width: 54px; height: 54px; }
.welcome-copy h2 { margin: 8px 0 9px; font-size: clamp(21px, 3vw, 29px); }
.welcome-copy > p:last-child { max-width: 650px; margin-bottom: 0; color: var(--space-muted); }
code { padding: 2px 5px; border-radius: 5px; background: color-mix(in srgb, var(--space-text) 7%, var(--space-surface)); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .9em; }
.scan-form { grid-column: 2; margin-top: 5px; }
.scan-form label, .dialog-field > span { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 650; }
.scan-input-row { display: flex; gap: 9px; }
.scan-input-row input, .dialog-field input { min-width: 0; width: 100%; min-height: 46px; padding: 0 13px; border: 1px solid var(--space-border); border-radius: 11px; color: var(--space-text); background: var(--space-bg); }
.scan-input-row input { flex: 1; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.field-note { margin: 7px 0 0; color: var(--space-muted); font-size: 12px; }
.scan-state { display: flex; gap: 20px; max-width: 1480px; margin: 0 auto 18px; padding: 14px 16px; }
.scan-state-copy { gap: 11px; min-width: 220px; }
.scan-state-copy strong { display: block; font-size: 13px; }
.scan-state-copy p { max-width: 380px; margin: 2px 0 0; overflow: hidden; color: var(--space-muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.status-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--space-muted); }
.status-dot.is-running { background: var(--space-accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--space-accent) 14%, transparent); animation: pulse 1.3s ease-in-out infinite; }
.status-dot.is-done { background: #16a34a; }
.status-dot.is-error { background: var(--space-danger); }
.scan-progress-wrap { display: flex; flex: 1; align-items: center; gap: 10px; }
.scan-progress-track { height: 7px; flex: 1; overflow: hidden; border-radius: 999px; background: color-mix(in srgb, var(--space-text) 10%, var(--space-surface)); }
.scan-progress-track span { display: block; height: 100%; border-radius: inherit; background: var(--space-accent); transition: width .25s ease; }
.progress-label { min-width: 44px; color: var(--space-muted); font-size: 12px; text-align: right; }
.summary-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; max-width: 1480px; margin: 0 auto 18px; }
.summary-card { display: flex; min-width: 0; gap: 12px; padding: 16px; }
.summary-icon { width: 38px; height: 38px; border-radius: 12px; color: var(--space-accent-strong); background: color-mix(in srgb, var(--space-accent) 11%, var(--space-surface)); }
.summary-icon svg { width: 20px; height: 20px; }
.summary-card > div { min-width: 0; }
.summary-label, .summary-card small { display: block; color: var(--space-muted); font-size: 11px; }
.summary-card strong { display: block; margin: 2px 0 1px; font-size: clamp(18px, 2vw, 24px); letter-spacing: -.025em; line-height: 1.2; }
.summary-card small { white-space: nowrap; }
.summary-warning .summary-icon { color: #b45309; background: color-mix(in srgb, #f59e0b 15%, var(--space-surface)); }
.work-area { display: grid; grid-template-columns: minmax(0, 1.65fr) minmax(300px, .75fr); gap: 16px; max-width: 1480px; margin: 0 auto; align-items: start; }
.main-column { min-width: 0; }
.section-heading, .list-heading { justify-content: space-between; gap: 12px; margin: 1px 0 10px; }
.section-heading h2, .list-heading h2 { font-size: 18px; }
.map-tools { gap: 9px; }
.map-legend { display: flex; align-items: center; gap: 7px; color: var(--space-muted); font-size: 11px; }
.legend-dot { width: 9px; height: 9px; border-radius: 3px; background: var(--space-accent); }
.icon-button { display: grid; width: 42px; height: 42px; flex: none; place-items: center; border: 1px solid var(--space-border); border-radius: 12px; color: var(--space-text); background: var(--space-surface); }
.icon-button:hover:not(:disabled) { color: var(--space-accent-strong); background: color-mix(in srgb, var(--space-accent) 6%, var(--space-surface)); }
.icon-button svg { width: 19px; height: 19px; }
.breadcrumbs { display: flex; gap: 3px; margin: 0 0 9px; overflow-x: auto; white-space: nowrap; scrollbar-width: thin; }
.crumb { min-height: 34px; padding: 0 8px; border: 0; border-radius: 8px; color: var(--space-muted); background: transparent; font-size: 12px; }
.crumb + .crumb::before { content: "/"; margin-right: 10px; color: color-mix(in srgb, var(--space-muted) 62%, transparent); }
.crumb-current { color: var(--space-text); font-weight: 650; }
.map-card { padding: 10px; }
.treemap-frame { overflow: hidden; border-radius: 11px; }
.treemap { display: block; width: 100%; height: auto; max-height: 370px; aspect-ratio: 3 / 1; }
.treemap-cell { cursor: pointer; outline: none; }
.treemap-cell rect { fill: var(--cell-color, #64748b); stroke: var(--space-surface); stroke-width: 2px; transition: filter .14s ease; }
.treemap-cell:hover rect, .treemap-cell:focus-visible rect { filter: brightness(.9); }
.treemap-cell:focus-visible rect { stroke: var(--space-text); stroke-width: 3px; }
.treemap-cell.category-source { --cell-color: #0d9488; }.treemap-cell.category-config { --cell-color: #2563eb; }.treemap-cell.category-document { --cell-color: #7c3aed; }.treemap-cell.category-package { --cell-color: #ea580c; }.treemap-cell.category-archive { --cell-color: #b45309; }.treemap-cell.category-image { --cell-color: #db2777; }.treemap-cell.category-audio { --cell-color: #4f46e5; }.treemap-cell.category-video { --cell-color: #c026d3; }.treemap-cell.category-database { --cell-color: #0f766e; }.treemap-cell.category-logs { --cell-color: #64748b; }.treemap-cell.category-cache { --cell-color: #0891b2; }.treemap-cell.category-dependency { --cell-color: #16a34a; }.treemap-cell.category-build { --cell-color: #d97706; }.treemap-cell.category-repository { --cell-color: #6366f1; }.treemap-cell.category-folder { --cell-color: #0f766e; }.treemap-cell.category-link { --cell-color: #9333ea; }.treemap-cell.category-other { --cell-color: #64748b; }
.map-label, .map-size { fill: #fff; pointer-events: none; font-family: inherit; }
.map-label { font-size: 13px; font-weight: 700; }
.map-size { fill: rgba(255,255,255,.84); font-size: 11px; }
.map-empty { display: flex; min-height: 150px; flex-direction: column; align-items: center; justify-content: center; gap: 7px; color: var(--space-muted); text-align: center; }
.map-empty svg { width: 30px; height: 30px; color: var(--space-accent-strong); }
.map-empty strong { color: var(--space-text); font-size: 13px; }
.map-empty span, .map-footnote { margin: 0; color: var(--space-muted); font-size: 11px; }
.map-footnote { padding: 7px 2px 0; }
.list-heading { margin-top: 24px; }
.list-controls { gap: 8px; }
.search-box { display: flex; width: min(260px, 36vw); min-height: 42px; align-items: center; gap: 8px; padding: 0 10px; border: 1px solid var(--space-border); border-radius: 11px; background: var(--space-surface); }
.search-box svg { width: 17px; height: 17px; flex: none; color: var(--space-muted); }
.search-box input { width: 100%; min-width: 0; border: 0; outline: none; color: var(--space-text); background: transparent; font-size: 12px; }
.sort-select select { min-height: 42px; max-width: 130px; padding: 0 9px; border: 1px solid var(--space-border); border-radius: 11px; color: var(--space-text); background: var(--space-surface); font-size: 12px; }
.file-list { overflow: hidden; }
.file-row { width: 100%; min-height: 63px; gap: 12px; padding: 9px 13px; border: 0; border-bottom: 1px solid var(--space-border); color: var(--space-text); background: transparent; text-align: left; }
.file-row:last-of-type { border-bottom: 0; }
.file-row:hover, .file-row-selected { background: color-mix(in srgb, var(--space-accent) 6%, var(--space-surface)); }
.file-row-selected { box-shadow: inset 3px 0 var(--space-accent); }
.file-type-icon { width: 36px; height: 36px; border-radius: 11px; color: var(--space-accent-strong); background: color-mix(in srgb, var(--space-accent) 10%, var(--space-surface)); }
.file-type-icon svg { width: 21px; height: 21px; }
.file-primary { display: flex; min-width: 0; flex: 1; flex-direction: column; }
.file-primary strong { overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.file-primary small { overflow: hidden; color: var(--space-muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
.file-purpose { min-width: 62px; color: var(--space-muted); font-size: 11px; }
.file-size { min-width: 75px; color: var(--space-text); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; text-align: right; }
.row-chevron { color: var(--space-muted); font-size: 21px; line-height: 1; }
.list-empty { margin: 0; padding: 32px 16px; color: var(--space-muted); text-align: center; }
.load-more-wrap { display: flex; justify-content: center; padding: 12px; border-top: 1px solid var(--space-border); }
.load-more-wrap .button { min-height: 40px; font-size: 12px; }
.list-count { margin: 0; padding: 9px 13px; border-top: 1px solid var(--space-border); color: var(--space-muted); font-size: 11px; }
.detail-column { position: sticky; top: 12px; min-width: 0; padding: 17px; }
.detail-header { gap: 11px; }
.detail-icon { width: 44px; height: 44px; border-radius: 13px; color: var(--space-accent-strong); background: color-mix(in srgb, var(--space-accent) 10%, var(--space-surface)); }
.detail-icon svg { width: 24px; height: 24px; }
.detail-title { min-width: 0; flex: 1; }
.detail-title h2 { overflow-wrap: anywhere; font-size: 18px; }
.detail-close { width: 38px; height: 38px; }
.detail-path { margin: 13px 0; overflow-wrap: anywhere; color: var(--space-muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
.detail-size-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.detail-size-grid > div { min-width: 0; padding: 12px; border: 1px solid var(--space-border); border-radius: 12px; background: color-mix(in srgb, var(--space-text) 3%, var(--space-surface)); }
.detail-size-grid span, .detail-size-grid strong { display: block; }
.detail-size-grid span { color: var(--space-muted); font-size: 10px; }
.detail-size-grid strong { margin-top: 4px; font-size: 14px; overflow-wrap: anywhere; }
.purpose-card { margin-top: 12px; padding: 13px; border: 1px solid var(--space-border); border-radius: 13px; }
.purpose-heading { display: flex; align-items: center; gap: 7px; }
.purpose-badge, .offline-badge { display: inline-flex; align-items: center; min-height: 24px; padding: 0 8px; border-radius: 999px; font-size: 10px; font-weight: 700; }
.purpose-badge { color: var(--space-accent-strong); background: color-mix(in srgb, var(--space-accent) 12%, var(--space-surface)); }
.offline-badge { color: var(--space-muted); background: color-mix(in srgb, var(--space-text) 7%, var(--space-surface)); }
.purpose-card p { margin: 10px 0 6px; font-size: 12px; }
.purpose-card small, .detail-footnote, .protected-note { display: block; margin: 0; color: var(--space-muted); font-size: 10px; }
.preview-button { width: 100%; margin-top: 11px; }
.preview-card { margin-top: 11px; padding: 12px; border: 1px solid var(--space-border); border-radius: 12px; }
.preview-heading { display: flex; align-items: center; justify-content: space-between; }
.preview-heading strong { font-size: 12px; }
.preview-card pre { max-height: 210px; margin: 8px 0 0; overflow: auto; color: var(--space-text); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.preview-card small { color: var(--space-muted); font-size: 10px; }
.preview-message { margin: 10px 0 0; color: var(--space-muted); font-size: 12px; }
.detail-actions { flex-wrap: wrap; gap: 7px; margin-top: 14px; }
.detail-actions .button { flex: 1 1 42%; min-height: 42px; padding: 0 9px; font-size: 11px; }
.detail-actions .button-danger { flex-basis: 100%; }
.detail-footnote { margin-top: 11px; line-height: 1.55; }
.protected-note { margin-top: 11px; color: #a16207; }
.detail-placeholder { display: flex; min-height: 340px; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: var(--space-muted); text-align: center; }
.detail-placeholder svg { width: 46px; height: 46px; margin-bottom: 6px; color: var(--space-accent-strong); opacity: .75; }
.detail-placeholder strong { color: var(--space-text); font-size: 14px; }
.detail-placeholder span { max-width: 230px; font-size: 11px; }
.dialog-backdrop, .trash-overlay { position: fixed; z-index: 1000; inset: 0; display: grid; place-items: center; padding: 18px; background: rgba(15, 23, 42, .48); }
.dialog-panel { width: min(100%, 450px); padding: 20px; border: 1px solid var(--space-border); border-radius: 18px; background: var(--space-surface); box-shadow: 0 24px 80px rgba(15, 23, 42, .22); }
.dialog-heading { justify-content: space-between; gap: 12px; }
.dialog-heading h2 { font-size: 20px; }
.dialog-body { margin: 15px 0; color: var(--space-muted); font-size: 13px; overflow-wrap: anywhere; }
.dialog-field { display: block; margin: 12px 0; }
.dialog-field input { background: var(--space-bg); }
.dialog-error { margin: 8px 0; color: var(--space-danger); font-size: 12px; }
.dialog-actions { justify-content: flex-end; gap: 8px; margin-top: 18px; }
.dialog-actions .button { min-width: 92px; }
.text-button { min-height: 36px; padding: 0 8px; border: 0; border-radius: 8px; color: var(--space-accent-strong); background: transparent; font-size: 11px; font-weight: 650; }
.text-button:hover { background: color-mix(in srgb, var(--space-accent) 8%, var(--space-surface)); }
.danger-text { color: var(--space-danger); }
.toast { position: fixed; z-index: 1200; right: 18px; bottom: max(18px, env(safe-area-inset-bottom)); max-width: min(420px, calc(100vw - 36px)); padding: 12px 16px; border-radius: 12px; color: #fff; background: #172b35; box-shadow: 0 12px 36px rgba(0,0,0,.2); font-size: 13px; }
.global-error { position: fixed; z-index: 1201; left: 50%; bottom: max(18px, env(safe-area-inset-bottom)); display: flex; align-items: center; gap: 12px; width: min(620px, calc(100vw - 36px)); transform: translateX(-50%); padding: 10px 12px; border: 1px solid color-mix(in srgb, var(--space-danger) 38%, transparent); border-radius: 12px; color: var(--space-danger); background: var(--space-surface); box-shadow: 0 12px 36px rgba(0,0,0,.14); font-size: 12px; }
.global-error .text-button { margin-left: auto; }
.trash-overlay { z-index: 900; align-items: start; overflow-y: auto; padding: 5vh 16px; }
.trash-panel { width: min(100%, 860px); max-height: 90vh; overflow: hidden; border: 1px solid var(--space-border); border-radius: 20px; background: var(--space-surface); box-shadow: 0 24px 80px rgba(15, 23, 42, .24); }
.trash-header { justify-content: space-between; gap: 18px; padding: 20px; border-bottom: 1px solid var(--space-border); }
.trash-header h2 { font-size: 22px; }
.trash-header p:last-child { margin: 5px 0 0; color: var(--space-muted); font-size: 12px; }
.trash-loading, .trash-empty { display: flex; min-height: 220px; flex-direction: column; align-items: center; justify-content: center; gap: 9px; color: var(--space-muted); font-size: 12px; }
.trash-empty svg { width: 32px; height: 32px; margin-bottom: 4px; }
.trash-empty strong { color: var(--space-text); font-size: 14px; }
.trash-list { max-height: calc(90vh - 100px); overflow: auto; }
.trash-row { gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--space-border); }
.trash-item-icon { width: 36px; height: 36px; border-radius: 10px; color: var(--space-accent-strong); background: color-mix(in srgb, var(--space-accent) 10%, var(--space-surface)); }
.trash-item-icon svg { width: 20px; height: 20px; }
.trash-item-main { display: flex; min-width: 0; flex: 1; flex-direction: column; }
.trash-item-main strong, .trash-item-main small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.trash-item-main strong { font-size: 12px; }
.trash-item-main small { color: var(--space-muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; }
.trash-item-size { min-width: 72px; color: var(--space-muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; text-align: right; }
.trash-row-actions { gap: 4px; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; clip-path: inset(50%); }
@keyframes pulse { 50% { opacity: .45; } }
:global(body) { margin: 0; }
:global(#app) { min-height: 100dvh; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; scroll-behavior: auto !important; transition-duration: .01ms !important; }
}
@media (max-width: 1100px) {
  .summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .work-area { grid-template-columns: minmax(0, 1.4fr) minmax(280px, .8fr); }
  .file-purpose { display: none; }
}
@media (max-width: 760px) {
  .space-app { padding: 16px 12px max(20px, env(safe-area-inset-bottom)); }
  .app-header { align-items: flex-start; }
  .header-actions { flex-wrap: wrap; justify-content: flex-end; }
  .header-actions .button { min-height: 42px; padding: 0 10px; font-size: 12px; }
  .header-actions .button svg { width: 16px; height: 16px; }
  .welcome-panel { grid-template-columns: 1fr; gap: 12px; margin-top: 4vh; padding: 21px; }
  .welcome-icon { width: 54px; height: 54px; }
  .welcome-icon svg { width: 46px; height: 46px; }
  .scan-form { grid-column: 1; }
  .scan-input-row { flex-direction: column; }
  .scan-input-row .start-button { width: 100%; }
  .scan-state { flex-wrap: wrap; gap: 9px 12px; padding: 12px; }
  .scan-state-copy { min-width: 0; flex: 1; }
  .scan-progress-wrap { order: 3; flex-basis: 100%; }
  .scan-state > .button { min-height: 36px; padding: 0 9px; font-size: 11px; }
  .summary-grid { gap: 8px; }
  .summary-card { align-items: flex-start; gap: 8px; padding: 11px 9px; }
  .summary-icon { width: 31px; height: 31px; border-radius: 10px; }
  .summary-icon svg { width: 17px; height: 17px; }
  .summary-card strong { font-size: 17px; }
  .summary-card small { white-space: normal; font-size: 9px; }
  .work-area { display: flex; flex-direction: column; gap: 12px; }
  .main-column, .detail-column { width: 100%; }
  .detail-column { position: static; order: -1; }
  .detail-placeholder { min-height: 100px; }
  .section-heading, .list-heading { align-items: flex-end; }
  .list-heading { flex-direction: column; align-items: stretch; }
  .list-controls { width: 100%; }
  .search-box { width: auto; flex: 1; }
  .sort-select select { max-width: 125px; }
  .map-card { padding: 7px; }
  .treemap { min-height: 160px; aspect-ratio: 1.8 / 1; }
  .file-row { gap: 8px; padding: 8px; }
  .file-type-icon { width: 32px; height: 32px; }
  .file-primary strong { font-size: 12px; }
  .file-primary small { font-size: 9px; }
  .file-size { min-width: 54px; font-size: 10px; }
  .row-chevron { display: none; }
  .trash-row { flex-wrap: wrap; }
  .trash-item-main { flex-basis: calc(100% - 60px); }
  .trash-item-size { margin-left: 48px; text-align: left; }
  .trash-row-actions { margin-left: auto; }
}
@media (max-width: 420px) {
  .header-actions .button span:not(.button-count) { display: none; }
  .header-actions .button { width: 42px; padding: 0; }
  .summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .summary-card { min-height: 91px; }
  .detail-actions .button { flex-basis: 45%; }
  .dialog-panel { padding: 16px; }
}
</style>
