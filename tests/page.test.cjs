const vm = require('node:vm');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { setImmediate: tick } = require('node:timers/promises');

const { test } = require('node:test');
const { crc32, inflateSync } = require('node:zlib');
const project = path.dirname(__dirname);
process.env.CONTAINER_SPACE_SCAN_SNAPSHOT_FILE = path.join(os.tmpdir(), `container-space-manager-page-scan-${process.pid}.json.gz`);
process.env.CONTAINER_SPACE_NOTES_FILE = path.join(os.tmpdir(), `container-space-manager-page-notes-${process.pid}.json`);
process.env.CONTAINER_SPACE_GUIDE_FILE = path.join(os.tmpdir(), `container-space-manager-page-guide-${process.pid}.json`);
process.env.AICODE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'csm-page-prefs-'));
process.on('exit', () => fs.rmSync(process.env.AICODE_DATA_DIR, { recursive: true, force: true }));
const main = fs.readFileSync(path.join(project, 'dist/pages/main.js'), 'utf8');
const pageHtml = fs.readFileSync(path.join(project, 'dist/pages/index.html'), 'utf8');
const pageCss = fs.readFileSync(path.join(project, 'dist/pages/app.css'), 'utf8');
const optical = fs.readFileSync(path.join(project, 'dist/pages/optical-glass.js'), 'utf8');
const opticalCss = fs.readFileSync(path.join(project, 'dist/pages/optical-glass.css'), 'utf8');
assert.match(pageHtml, /optical-glass\.css\?v=/);
assert.match(pageHtml, /optical-glass\.js\?v=/);
assert.match(optical, /customElements\.define\('csm-optical-stage'/);
assert.match(optical, /getContext\('webgl'/);
assert.match(optical, /VERTEX_SHADER/);
assert.match(optical, /FRAGMENT_SHADER/);
assert.match(optical, /roundedSdf/);
assert.ok(optical.includes('gl.uniform4fv(this.uniforms.radius, rect.radii)'));
assert.ok(!optical.includes('ctx.fillStyle = style.backgroundColor'));
assert.match(optical, /backgroundTexture/);
assert.match(optical, /selectedPosition/);
assert.match(optical, /pressPointer/);
assert.match(opticalCss, /--glass-bg:/);
assert.match(opticalCss, /--glass-shadow:/);
assert.match(opticalCss, /inset 0 -18px 26px -18px rgb\(var\(--optic-rgb\) \/ \.56\)/);
assert.match(opticalCss, /backdrop-filter: var\(--glass-blur\) !important/);
assert.match(opticalCss, /--optic-muted: #c8bfd4/);
assert.match(optical, /float foot = gaussian/);
assert.match(optical, /float pressSpark = /);
assert.match(optical, /vec3\(1\.0\) \* pressSpark \* 0\.2/);
assert.match(optical, /this\.lights\[1\]\.move\(event\.clientX, event\.clientY, 0\.34, 0\.46\)/);
assert.match(main, /四套光色/);
assert.match(opticalCss, /cubic-bezier\(\.21,\.94,\.17,1\.045\)/);
assert.match(opticalCss, /\.space-app \.bottom-nav \{/);
assert.match(opticalCss, /border-radius: 999px !important/);
assert.match(main, /homeActive \? 38 : browseActive \? 62 : 86/);
assert.match(opticalCss, /\.subpage\.subpage-scan-start[\s\S]*?min-height: 100dvh/);
assert.match(optical, /fillRect\(0, 0, this\.width, this\.height\)/);
assert.match(main, /nav-optical-puck/);
assert.match(main, /<span class="nav-optical-puck" aria-hidden="true"><\/span>/);
assert.doesNotMatch(main, /nav-optical-puck[^>]*><svg/);
assert.match(opticalCss, /\.space-app \.bottom-nav-item\.active \.icon \{ transform: scale\(1\.08\); filter: drop-shadow/);
assert.match(opticalCss, /\.space-app \.bottom-nav-item:active \{ transform: scale\(\.88\)/);
assert.match(opticalCss, /--glass-blur: blur\(16px\) saturate\(1\.35\)/);
assert.match(main, /aria-label="主页"/);
assert.match(main, /aria-label="浏览"/);
assert.doesNotMatch(main, /nav-home.*<span>主页/);
assert.match(optical, /@keyframes drift/);
assert.match(optical, /FLOW_FRAGMENT_SHADER/);
assert.match(optical, /starLayer/);
assert.match(optical, /float spikeH/);
assert.match(optical, /float spikeV/);
assert.match(optical, /vec2 starFlow/);
assert.match(optical, /vec2 sway/);
assert.match(optical, /vec3 tint = mix/);
assert.match(optical, /class FlowRenderer/);
assert.match(optical, /flow-canvas/);
assert.doesNotMatch(optical, /hash21|noise2/);
assert.match(optical, /const haloActive = !this\.reducedMotion && flowReady/);
assert.match(optical, /const flowReady = Boolean\(this\.flowActive && this\.flowRender\?\.ready\)/);
assert.match(optical, /syncFlowMode\(\)/);
assert.match(optical, /this\.colorMode === 'dark'/);
assert.match(optical, /const initialColorMode = host\.getAttribute\('color-mode'\)/);
assert.match(optical, /this\.colorMode = initialColorMode === 'light' \|\| initialColorMode === 'dark' \? initialColorMode : ''/);
assert.match(optical, /this\.flowRender\.dispose\(\)/);
assert.match(optical, /:host\(\[data-flow="off"\]\) \.flow,:host\(\[color-mode="light"\]\) \.flow\{display:none\}/);
assert.match(opticalCss, /csm-optical-stage\[data-flow="off"\] \.flow,[\s\S]*?display: none !important/);
assert.match(optical, /:host\(\[data-flow="gl"\]\) \.flow-canvas\{display:block\}/);
assert.match(optical, /:host\(\[data-flow="gl"\]\) \.flow::before,:host\(\[data-flow="gl"\]\) \.flow::after\{display:none\}/);
test('flow gradients fade out before every rotating layer edge', () => {
  const layers = optical.slice(optical.indexOf('.flow::before'), optical.indexOf('@keyframes drift'));
  const gradients = [...layers.matchAll(/ellipse ([\d.]+)% ([\d.]+)% at ([\d.]+)% ([\d.]+)%.*?transparent ([\d.]+)%\)/g)];
  assert.equal(gradients.length, 4);
  for (const match of gradients) {
    const [rx, ry, x, y, stop] = match.slice(1).map(Number);
    assert.ok(rx * stop / 100 < Math.min(x, 100 - x));
    assert.ok(ry * stop / 100 < Math.min(y, 100 - y));
  }
});
assert.match(opticalCss, /\.space-app\.view-chat \.chat-bottom \{ padding-bottom: max\(84px, calc\(74px \+ env\(safe-area-inset-bottom\)\)\) !important; \}/);
assert.match(opticalCss, /\.space-app\.view-chat\.chat-input-focus \.chat-bottom \{ padding-bottom: max\(8px, env\(safe-area-inset-bottom\)\) !important; \}/);
assert.ok(opticalCss.includes('.space-app .page .file-table-scroll .file-card-list { gap: 0; }'));
assert.ok(optical.includes("!item.closest('.file-table-scroll, .file-table-scroll + .list-footer')"));
assert.ok(optical.includes("record.target.closest?.('.file-table-scroll, .file-table-scroll + .list-footer, .space-strip')"));
assert.ok(optical.includes("event.pointerType === 'mouse'"));
assert.doesNotMatch(opticalCss, /button:active\s*\{\s*transform: scale/);
assert.match(optical, /pointerenter/);
assert.match(optical, /pointermove/);
assert.match(optical, /pointerdown/);
assert.match(optical, /pointerup/);
assert.match(optical, /pointerleave/);
assert.match(optical, /pointercancel/);
assert.match(optical, /webglcontextlost/);
assert.match(optical, /webglcontextrestored/);
assert.match(optical, /opticalFallback/);
assert.match(optical, /setColorMode/);
assert.match(opticalCss, /color-mode="light"/);
assert.match(opticalCss, /backdrop-filter:\s*none/);
assert.match(opticalCss, /prefers-reduced-motion/);
assert.doesNotMatch(pageCss, /max-height:\s*\d+vh/);
assert.match(pageCss, /#viewer-slot\s*\{\s*display:\s*block/);
assert.match(pageHtml, /main\.js\?v=/);
assert.match(main, /expand-scan/);
assert.match(main, /ui\.scan\.expand/);
assert.match(main, /ui\.scan\.refreshDirectory/);
assert.match(pageHtml, /app\.css\?v=/);
assert.match(main, /viewer-version/);
assert.match(main, /withTimeout/);
assert.match(main, /chatPageHtml/);
assert.match(main, /aria-label="AI 对话"/);
assert.doesNotMatch(main, /propose_cleanup_plan|chat-forward|forwardChatPlan|chat-plan/);
assert.doesNotMatch(main, /aicode\.chat\.sendMessage|aicode\.chat\.createSession/);
assert.doesNotMatch(main, /aicode\.permissions/);
assert.match(main, /requestChatPermission/);
assert.match(main, /chat-permission-root/);
assert.match(main, /permissionOverlayRoot/);
assert.match(main, /chat-permission-mask/);
assert.match(main, /state\.chat\.permission/);
assert.match(pageHtml, /id="chat-permission-root"/);
assert.match(pageCss, /\.csm-permission-root/);
assert.match(main, /chat-permission-allow/);
assert.match(main, /chat-permission-deny/);
assert.match(pageCss, /\.chat-permission-mask/);
assert.match(main, /chat-input-focus/);
assert.match(main, /arrowUp/);
assert.match(main, /chat-session-delete/);
assert.match(main, /chat-history-toggle/);
assert.match(main, /chatTextHtml/);
assert.match(main, /persistChatState/);
assert.match(main, /data-action="refresh-browse"/);
assert.match(main, /refreshBrowseCurrentDirectory/);
assert.match(main, /force: true/);
assert.match(main, /data-action="entry-menu-select"/);
assert.match(main, /selection-topbar/);
assert.match(main, /clipboardBarHtml/);
assert.match(main, /setClipboard/);
assert.match(main, /pasteClipboard/);
assert.match(main, /data-action="selection-copy"/);
assert.match(main, /data-action="selection-cut"/);
assert.match(main, /data-action="entry-menu-copy"/);
assert.match(main, /data-action="entry-menu-cut"/);
assert.match(main, /data-action="clipboard-paste"/);
assert.match(main, /ui\.files\.copy/);
assert.match(main, /renameIfExists/);
assert.match(main, /trashRowHtml/);
assert.match(main, /sortTrashItems/);
assert.match(main, /trashSelectionBarHtml/);
assert.match(main, /data-action="trash-item-open"/);
assert.match(main, /data-action="trash-selection-restore"/);
assert.match(main, /data-action="trash-selection-purge"/);
assert.match(main, /type === 'trash-menu'/);
assert.match(main, /trash-restore-selection/);
assert.match(main, /trash-purge-selection/);
assert.match(pageCss, /\.clipboard-bar/);
assert.match(pageCss, /\.trash-menu-hint/);
assert.doesNotMatch(main, /class="file-card trash-card"/);
assert.match(main, /longPressTimer/);
assert.match(main, /selection-trash/);
assert.match(main, /refreshDirectoriesForPaths/);
assert.match(main, /reloadCurrentViewAfterMutation/);
assert.match(main, /parentDirectories/);
assert.match(main, /movePickerHtml/);
assert.match(main, /picker-open/);
assert.match(main, /picker-choose/);
assert.match(pageCss, /\.picker-list/);
assert.match(main, /column-order-up/);
assert.match(main, /reset-column-order/);
assert.match(main, /toggle-notes-expanded/);
assert.match(main, /entry-purpose/);
assert.match(pageCss, /--col-name/);
assert.match(pageCss, /\.space-app \.entry-purpose/);
assert.match(pageCss, /white-space: normal; overflow-wrap: anywhere/);
assert.match(pageCss, /\.column-order-list/);
const quickToolsBlock = main.slice(main.indexOf('const QUICK_TOOLS'), main.indexOf('const SCOPES'));
assert.match(quickToolsBlock, /key: 'empty'/);
assert.match(quickToolsBlock, /key: 'large'/);
assert.match(quickToolsBlock, /key: 'cache'/);
assert.doesNotMatch(quickToolsBlock, /analysis|hidden|空间分析|隐藏文件/);
assert.match(main, /clean-empty-all/);
assert.match(main, /clean-cache-all/);
assert.match(main, /ui\.files\.cleanEmpty/);
assert.match(main, /ui\.files\.cleanCache/);
assert.match(main, /function cleanupBarHtml/);
assert.match(main, /AI 分析全部/);
assert.match(main, /cleanup-ai-analyze/);
assert.match(main, /space_browse_files/);
assert.match(main, /space_storage_overview/);
assert.match(main, /space_scan_status/);
assert.match(main, /space_trash_list/);
assert.match(main, /space_create_entry/);
assert.match(main, /space_rename_entry/);
assert.match(main, /space_move_entry/);
assert.match(main, /space_restore_trash/);
assert.match(main, /space_clean_cleanup/);
assert.match(main, /CHAT_BROWSE_MODES/);
assert.match(main, /CHAT_EXECUTE_TOOLS/);
assert.match(main, /要求 按 offset\/limit 分页|按 offset\/limit 分页/);
assert.match(main, /不要把全部条目逐条复述/);
assert.match(main, /ui\.scan\.cleanup/);
assert.match(main, /cleanupNoticeHtml/);
assert.match(main, /data-action="open-trash"/);
assert.match(main, /dismiss-cleanup-notice/);
assert.match(main, /先移入各自目录旁的回收站/);
assert.doesNotMatch(main, /输入“清理缓存”以继续|将永久删除/);
assert.match(main, /class="cleanup-bar"/);
assert.match(pageCss, /\.cleanup-bar/);
assert.match(pageCss, /\.cleanup-run/);
assert.match(pageCss, /\.cleanup-notice/);
assert.match(pageCss, /\.cleanup-actions/);
assert.match(pageCss, /\.space-app\.view-home \.quick-tools \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \}/);
assert.match(opticalCss, /\.space-app\.view-home \.quick-tools \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\) !important; \}/);
assert.match(opticalCss, /csm-optical-stage \.space-app \.cleanup-bar/);
assert.match(main, /data-action="open-settings-section"/);
assert.match(main, /SETTINGS_SECTIONS/);
assert.match(main, /settingsFoldHtml/);
assert.match(main, /class="settings-fold"/);
assert.match(main, /settings-home-list/);
assert.match(main, /class="detail-summary"/);
assert.match(main, /class="detail-fold"/);
assert.match(pageCss, /\.settings-home-card/);
assert.match(pageCss, /\.settings-fold/);
assert.match(pageCss, /\.detail-summary/);
assert.match(pageCss, /\.detail-fold/);
assert.match(opticalCss, /\.settings-home-card/);
assert.match(opticalCss, /\.detail-summary/);
assert.match(main, /class="image-zoom"/);
assert.match(main, /image-zoom-indicator/);
assert.match(main, /draggable="false"/);
assert.match(main, /clampImageZoom/);
assert.match(main, /applyImageTransform/);
assert.match(main, /ensureImageGesture/);
assert.match(main, /imagePinchBaseline/);
assert.match(main, /pointers\.size >= 2/);
assert.match(pageCss, /\.image-pan \{[^}]*touch-action: pan-y/);
assert.match(pageCss, /\.image-pan\.zoomed \{[^}]*touch-action: none/);
assert.match(pageCss, /\.image-pan > \.image-zoom \{ transition: none !important; \}/);
assert.match(pageCss, /\.image-fullscreen-page \{[^}]*position: fixed/);
assert.match(pageCss, /\.media-viewer\.is-fullscreen \{[^}]*top: 0/);
assert.match(main, /function openImageFullscreen/);
assert.match(main, /function setVideoFullscreen/);
assert.match(main, /function fitFullscreenVideo/);
assert.match(main, /function lockFullscreenOrientation/);
assert.match(main, /orientationchange/);
assert.match(main, /videoWidth/);
assert.match(pageCss, /\.media-viewer\.is-fullscreen \.viewer-video/);
assert.match(main, /action === 'image-fullscreen'/);
assert.match(main, /data-action="video-fullscreen"/);
assert.match(main, /class="detail-page image-fullscreen-page"/);
assert.match(main, /media-viewer\.is-fullscreen|is-fullscreen/);
assert.match(pageCss, /\.image-fullscreen-page/);
assert.match(pageCss, /\.media-viewer\.is-fullscreen/);
assert.match(pageCss, /\.media-toolbar/);
assert.match(pageCss, /\.context-menu-item/);
assert.match(pageCss, /\.selection-bar/);
assert.match(pageCss, /\.select-box/);
assert.match(main, /aria-label="打开设置"/);
assert.doesNotMatch(main, /csm-drawer-context|csm-drawer-grid|drawer-count/);
assert.doesNotMatch(main, /csm-drawer-brand/);
assert.doesNotMatch(main, /folderPurpose/);
assert.match(main, /ui\.notes\.save/);
assert.match(main, /ui\.notes\.list/);
assert.match(main, /generate-ai-notes/);
assert.match(main, /stop-ai-notes/);
assert.match(main, /stopNotesGeneration/);
assert.match(main, /parseNotesMap/);
assert.match(main, /write_entry_notes/);
assert.match(main, /notesFromToolCalls/);
assert.match(main, /extractNotesFromText/);
assert.match(main, /data-action="ai-refresh-notes"/);
assert.match(main, /refreshCurrentListWithAiNotes/);
assert.match(main, /overwrite: force/);
assert.match(main, /batchSize = 24/);
assert.match(main, /for \(let start = 0; start < candidates\.length; start \+= batchSize\)/);
assert.match(main, /maxOutputTokens: Math\.min\(4000/);
assert.match(pageCss, /\.chat-list/);
assert.match(pageCss, /\.chat-sessions/);
assert.match(pageCss, /\.notes-path/);
assert.match(pageCss, /Desktop file manager theme/);
assert.match(main, /scanStartPageHtml/);
assert.match(main, /data-action="start-quick-scan"/);
assert.match(main, /data-action="start-full-scan"/);
assert.match(main, /beginInitialScan/);
assert.match(main, /不展开内部/);
assert.match(main, /<details class="scan-scope">/);
assert.match(opticalCss, /\.file-table-scroll \{[^}]*overflow-x: auto !important/);
assert.match(optical, /\.optical-webgl\{z-index:0\}/);
assert.match(main, /const GUIDE_STEPS = \[/);
assert.match(main, /function guidePageHtml/);
assert.match(main, /data-action="guide-next"/);
assert.match(main, /data-action="guide-prev"/);
assert.match(main, /data-action="guide-finish"/);
assert.match(main, /state\.guide\.initial/);
assert.match(main, /guide-header-blank/);
assert.match(main, /state\.guide\.initial\) \{[\s\S]*aicode\?\.ui\?\.close/);
assert.match(main, /return 'scan-start'/);
assert.match(main, /subpage-scan-start/);
assert.match(main, /loading-card/);
assert.ok(main.includes('subpage-scan-start loading-page'));
assert.ok(opticalCss.includes('min-height: var(--loading-height, 100vh)'));
assert.match(main, /正在读取扫描记录/);
assert.match(opticalCss, /\.subpage\.subpage-scan-start[\s\S]*?align-items: center/);
assert.match(opticalCss, /html\[data-csm-theme="light"\] body[\s\S]*?background-image:.*!important/);
assert.match(pageCss, /\.subpage-scan-start/);
assert.match(main, /guideVersion: GUIDE_VERSION/);
assert.match(main, /const GUIDE_VERSION = 4/);
assert.doesNotMatch(main, /guide-jump|去对应页面看看|jumpFromGuide/);
assert.match(main, /查看新手引导/);
assert.match(main, /ui\.guide\.get/);
assert.match(main, /ui\.guide\.set/);
assert.match(pageCss, /\.guide-page/);
assert.match(pageCss, /\.guide-progress/);
assert.match(pageCss, /\.guide-footer/);
assert.doesNotMatch(main, /startScan\('\/', \{ silent: true, ensure: true \}\)/);
assert.doesNotMatch(require('../plugin.json').contributes.hooks ? JSON.stringify(require('../plugin.json').contributes.hooks) : '', /app\.started/);
assert.match(pageCss, /\.start-card/);
assert.match(pageCss, /\.start-option\.quick/);
assert.match(pageCss, /\.scan-start-page/);
assert.match(main, /theme: 'dark'/);
assert.match(main, /opticalTheme: 'ice'/);
assert.match(main, /themeVersion: 2/);
assert.match(pageHtml, /theme="ice"/);
assert.match(opticalCss, /--optic-rgb: 102 221 245/);
assert.match(opticalCss, /--optic-accent: #66ddf5/);
assert.match(optical, /: 'ice';/);
assert.doesNotMatch(main, /key: 'workspace'/);
assert.doesNotMatch(main, /drawer-workspace/);
assert.match(main, /scopeNoticeHtml/);
assert.match(main, /无法在插件内扫描或读取/);
assert.doesNotMatch(main, /重新扫描当前范围/);
assert.match(pageCss, /\.scope-notice/);
assert.match(main, /installEdgeSwipeGuard/);
assert.match(main, /touchstart/);
assert.match(main, /touchmove/);
assert.match(main, /rightSwipe && !gesture\.horizontalAllowed/);
assert.match(main, /event\.preventDefault\(\)/);
assert.match(pageCss, /overscroll-behavior-x: none/);
assert.match(main, /chat-mode-toggle/);
assert.match(main, /chat-mode-pill/);
assert.match(main, /space_trash_paths/);
assert.match(main, /CHAT_TRASH_TOOL/);
assert.match(main, /chatToolsForMode/);
assert.match(main, /只读模式已拒绝/);
assert.match(main, /const chatMode = c\.mode === 'execute'/);
assert.match(pageCss, /\.chat-mode-pill\.execute/);
assert.match(opticalCss, /csm-optical-stage \.space-app \.chat-mode-pill\.execute/);
assert.match(main, /chatUserMarkersHtml/);
assert.match(main, /syncChatScrollState/);
assert.match(main, /scrollChatToUserMessage/);
assert.match(main, /scrollChatToBottom/);
assert.match(main, /data-action="chat-user-marker"/);
assert.match(main, /data-action="chat-jump-bottom"/);
assert.match(main, /data-chat-message-index/);
assert.match(main, /app\.addEventListener\('scroll'/);
assert.match(main, /atBottom/);
assert.match(main, /ui\.chat\.load/);
assert.match(main, /ui\.chat\.save/);
assert.match(main, /saveChatStateToHost/);
assert.match(main, /loadChatSessions\(/);
assert.match(main, /chatHostSaveChain/);
assert.match(pageCss, /\.chat-stage\s*\{/);
assert.match(pageCss, /\.chat-user-markers/);
assert.match(pageCss, /\.chat-jump-bottom\.visible/);
assert.match(opticalCss, /chat-user-markers/);
assert.match(opticalCss, /chat-jump-bottom/);
const manifest = require('../plugin.json');
assert.equal(manifest.icon, 'dist/icon.png');
const iconFile = fs.statSync(path.join(project, 'dist/icon.png'));
assert.ok(iconFile.size > 0 && iconFile.size <= 256 * 1024);
{
  const icon = fs.readFileSync(path.join(project, 'dist/icon.png'));
  assert.deepEqual([...icon.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const width = icon.readUInt32BE(16);
  const height = icon.readUInt32BE(20);
  const bitDepth = icon[24];
  const colorType = icon[25];
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  assert.ok(width > 0 && height > 0 && channels);
  let offset = 8;
  const idat = [];
  while (offset < icon.length) {
    const length = icon.readUInt32BE(offset);
    const type = icon.subarray(offset + 4, offset + 8).toString('ascii');
    const data = icon.subarray(offset + 8, offset + 8 + length);
    assert.equal(icon.readUInt32BE(offset + 8 + length), crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])) >>> 0);
    if (type === 'IDAT') idat.push(data);
    offset += 12 + length;
    if (type === 'IEND') break;
  }
  assert.equal(bitDepth, 8);
  const raw = inflateSync(Buffer.concat(idat));
  assert.equal(raw.length, height * (1 + width * channels));
}
assert.ok(manifest.description['zh-CN'].length <= 120);
assert.match(main, /navigateBrowseDirectory/);
assert.match(main, /keepItems/);
assert.match(main, /--csm-viewport-height/);
assert.match(pageCss, /min-height: var\(--csm-viewport-height, 100vh\)/);
assert.match(opticalCss, /min-height: var\(--csm-viewport-height, 100dvh\)/);
assert.match(main, /系统或插件目录受保护，内容可查看，但不能修改/);
assert.match(pageCss, /\.scan-chip-text\s*\{[^}]*white-space: normal/);
assert.match(pageCss, /\.setting-info small\s*\{[^}]*white-space: normal/);
assert.match(pageCss, /\.option-desc\s*\{[^}]*white-space: normal/);
assert.match(pageCss, /--surface: #252526/);
assert.match(pageCss, /\.space-app \.file-table-scroll/);
assert.match(pageCss, /\.space-app \.bottom-nav \{/);
assert.match(pageCss, /Home page keeps the previous card\/grid style/);
assert.match(pageCss, /\.space-app\.view-home \.category-grid/);
assert.doesNotMatch(pageCss, /\.space-app\.view-home \.bottom-nav/);
assert.match(main, /data-action="chat-stop"/);
assert.match(main, /data-action="chat-permission-allow"/);
assert.match(main, /data-action="chat-permission-deny"/);
assert.match(main, /CHAT_PROPOSE_DELETE_TOOL/);
assert.match(main, /space_propose_delete/);
assert.match(main, /chat-delete-card/);
assert.match(main, /data-action="chat-delete-confirm"/);
assert.match(main, /data-action="chat-delete-cancel"/);
assert.match(main, /chat-checkpoint-menu/);
assert.match(main, /chat-checkpoint-apply/);
assert.match(main, /恢复文件与对话/);
assert.match(main, /仅恢复对话/);
assert.match(main, /仅恢复文件/);
assert.match(pageCss, /\.chat-delete-card/);
assert.match(pageCss, /\.chat-checkpoint-toggle/);
assert.match(pageCss, /--danger: #ff3b4a/);
assert.match(pageCss, /--danger: #e0001b/);
assert.doesNotMatch(pageCss, /--danger: #ff6b7a/);
assert.match(opticalCss, /csm-optical-stage \.btn-danger,\s*csm-optical-stage \.danger \{ color: var\(--danger\) !important; \}/);
assert.doesNotMatch(opticalCss, /#ffb8c2/);
assert.match(main, /btn btn-danger cleanup-run/);
assert.match(main, /event\.type === 'reasoning'/);
assert.match(main, /scheduleChatRender/);
assert.match(main, /chat-reasoning/);
assert.match(main, /chat-tools/);
assert.match(main, /chat-task-head/);
assert.match(main, /chat-task-toggle/);
assert.match(main, /chat-thinking-toggle/);
assert.match(main, /chat-tool-group-toggle/);
assert.match(main, /chat-tool-toggle/);
assert.match(main, /chat-tool-group-title/);
assert.match(main, /chat-thinking-body/);
assert.match(main, /chat-wait-text chat-shimmer/);
assert.match(main, /chat-copy-btn/);
assert.match(main, /chat-dots/);
assert.match(main, /formatChatDuration/);
assert.match(main, /data-chat-scroll/);
assert.match(main, /taskState/);
assert.match(pageCss, /\.chat-thinking-body/);
assert.match(pageCss, /\.chat-tool-group/);
assert.match(pageCss, /\.chat-wait/);
assert.match(pageCss, /@keyframes chatShimmer/);
assert.match(opticalCss, /\.chat-bubble\.assistant/);
assert.ok(!optical.includes("'.chat-empty'"));
assert.match(pageCss, /\.chat-page/);
const { handlers } = require(path.join(project, 'dist/runtime/service.js'));

let tempRoot;
let homeDir;
const log = [];
const timers = new Map();
let timerSeq = 0;
let markup = '';
let permissionMarkup = '';
const permissionListeners = Object.create(null);
const permissionRootNode = {
  _markup: '',
  dataset: {},
  get innerHTML() { return this._markup; },
  set innerHTML(value) { this._markup = String(value); permissionMarkup = this._markup; },
  classList: { contains() { return false; }, toggle() {} },
  addEventListener(type, callback) { (permissionListeners[type] ||= []).push(callback); }
};
let renders = 0;
const nodes = Object.create(null);
const listeners = { click: [], input: [], keydown: [] };
const prefs = new Map();
const urlBlobs = new Map();
const revoked = new Set();
let urlSeq = 0;
const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const bitmapInputs = [];
let bitmapClosed = 0;
const canvasDraws = [];
const fallbackMedia = { added: 0, removed: 0, paused: 0, unloaded: 0 };
class MockBlob {
  constructor(parts, options) { this.parts = parts; this.type = options?.type || ''; }
  async arrayBuffer() {
    const bytes = Buffer.concat(this.parts.map(part => Buffer.from(part)));
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }
}
async function mockCreateImageBitmap(blob) {
  const bytes = Buffer.from(await blob.arrayBuffer());
  bitmapInputs.push(bytes);
  assert.equal(blob.type, 'image/png');
  assert.deepEqual(bytes, tinyPng);
  return {
    width: 1,
    height: 1,
    close() { bitmapClosed += 1; }
  };
}
function makeImageCanvas() {
  const context = { drawImage(...args) { canvasDraws.push(args); } };
  return {
    width: 0,
    height: 0,
    getContext(type) { assert.equal(type, '2d'); return context; }
  };
}
function makeFallbackMedia() {
  return {
    addEventListener(type) { if (type === 'error') fallbackMedia.added += 1; },
    removeEventListener(type) { if (type === 'error') fallbackMedia.removed += 1; },
    pause() { fallbackMedia.paused += 1; },
    removeAttribute(name) { if (name === 'src') fallbackMedia.unloaded += 1; },
    load() { fallbackMedia.unloaded += 1; }
  };
}
const mockURL = {
  createObjectURL(blob) { const url = `blob:real-${++urlSeq}`; urlBlobs.set(url, blob); return url; },
  revokeObjectURL(url) { revoked.add(url); }
};

function makeStoredZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nameBuffer = Buffer.from(name);
    const dataBuffer = Buffer.from(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc32(dataBuffer), 14);
    local.writeUInt32LE(dataBuffer.length, 18);
    local.writeUInt32LE(dataBuffer.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    localParts.push(local, nameBuffer, dataBuffer);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc32(dataBuffer), 16);
    central.writeUInt32LE(dataBuffer.length, 20);
    central.writeUInt32LE(dataBuffer.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuffer);
    offset += 30 + nameBuffer.length + dataBuffer.length;
  }
  const centralBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralBuffer, eocd]);
}

function makeNode(id, tagName = 'DIV') {
  let canvas;
  let media;
  return {
    id, tagName, _html: '', _updated: false, isConnected: true,
    get innerHTML() { return this._html; },
    set innerHTML(value) { this._updated = true; this._html = String(value); },
    value: '', disabled: false, style: {}, selectionStart: 0, selectionEnd: 0,
    setAttribute(key, value) { this[key] = String(value); },
    focus() { documentMock.activeElement = this; },
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; },
    querySelector(selector) {
      if (id !== 'viewer-slot') return null;
      if (selector === 'canvas.viewer-image-canvas' && this._html.includes('viewer-image-canvas')) return canvas ||= makeImageCanvas();
      if (selector === 'img,video,audio' && /<(?:img|video|audio)\b/.test(this._html)) return media ||= makeFallbackMedia();
      return null;
    },
    classList: { contains() { return false; }, toggle() {}, add() {}, remove() {} },
    closest() { return null; }
  };
}
function extractInputValue(html, id) {
  const match = html.match(new RegExp(`id="${id}"[^>]*value="([^"]*)"`));
  if (!match) return '';
  return match[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
const dynamicIds = ['home-content', 'scan-chip', 'browse-path-row', 'browse-results', 'page-content', 'analysis-top', 'analysis-map', 'analysis-crumbs', 'analysis-results', 'overlay-root', 'toast-root', 'viewer-slot'];
function resetNodes(html) {
  for (const key of Object.keys(nodes)) delete nodes[key];
  for (const id of dynamicIds) if (html.includes(`id="${id}"`)) nodes[id] = makeNode(id);
  for (const id of ['browse-search-input', 'dialog-input']) {
    if (html.includes(`id="${id}"`)) {
      const input = makeNode(id, 'INPUT');
      input.value = extractInputValue(html, id);
      nodes[id] = input;
    }
  }
}
const confirmButton = { disabled: false };
const chatJumpButton = {
  attrs: {}, tabIndex: 0, _visible: false,
  setAttribute(key, value) { this.attrs[key] = String(value); },
  classList: {
    toggle(name, force) { if (name === 'visible') chatJumpButton._visible = Boolean(force); },
    contains(name) { return name === 'visible' && chatJumpButton._visible; }
  }
};
const chatBodyMock = {
  scrollTop: 0, scrollHeight: 0, clientHeight: 0,
  _messageRects: new Map(),
  classList: { contains: name => name === 'chat-body' },
  getBoundingClientRect() { return { top: 40 }; },
  querySelector(selector) {
    const match = /^\[data-chat-message-index="(\d+)"\]$/.exec(selector);
    if (!match) return null;
    const entry = this._messageRects.get(match[1]);
    if (!entry) return null;
    return {
      getBoundingClientRect() { return { top: entry.top }; },
      offsetTop: entry.offsetTop ?? entry.top - 40 + chatBodyMock.scrollTop
    };
  }
};
const app = {
  className: '', _markup: '', style: { setProperty() {}, removeProperty() {} },
  get innerHTML() { return this._markup; },
  set innerHTML(value) { renders += 1; this._markup = String(value); markup = this._markup; resetNodes(markup); },
  querySelector(selector) {
    if (selector === '.nav-optical-puck' && this._markup.includes('nav-optical-puck')) {
      return { style: {}, getBoundingClientRect() { return {}; }, isConnected: true };
    }
    if (selector === '.chat-body') return chatBodyMock;
    if (selector === '.chat-jump-bottom' && this._markup.includes('chat-jump-bottom')) return chatJumpButton;
    return selector.includes('confirm-dialog') ? confirmButton : null;
  },
  querySelectorAll() { return []; },
  addEventListener(type, callback) { (listeners[type] ||= []).push(callback); }
};
const documentListeners = Object.create(null);
const documentMock = {
  activeElement: null,
  getElementById(id) {
    if (id === 'app') return app;
    if (id === 'chat-permission-root') return permissionRootNode;
    return nodes[id] || null;
  },
  querySelectorAll() { return []; },
  addEventListener(type, callback) { (documentListeners[type] ||= []).push(callback); },
  body: { classList: { toggle() {} }, style: {} },
  documentElement: { dataset: {} }
};
async function invoke(name, rawArgs) {
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
  log.push({ name, args });
  const handler = handlers[name];
  if (!handler) throw new Error(`Unexpected handler ${name}`);
  const result = await handler(args);
  return result === undefined ? null : JSON.parse(JSON.stringify(result));
}
let back;
const windowMock = {
  scrollY: 0,
  scrollTo(x, y) { this.scrollY = y; },
  aicode: {
    ui: { async onBack(handler) { back = handler; } },
    invoke,
    context: async () => ({ workspace: path.join(os.homedir(), 'workspace'), workspaceName: '外部工作区', home: homeDir })
  },
  localStorage: {
    getItem(key) { return prefs.has(key) ? prefs.get(key) : null; },
    setItem(key, value) { prefs.set(key, String(value)); }
  },
  setTimeout(callback, delay) { const id = ++timerSeq; timers.set(id, { fn: callback, ms: Number(delay) || 0 }); return id; },
  clearTimeout(id) { timers.delete(id); },
  addEventListener() {}
};
const context = vm.createContext({
  window: windowMock, document: documentMock, console, Intl, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, Promise, Error,
  Blob: MockBlob, URL: mockURL, createImageBitmap: mockCreateImageBitmap, navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/134 Mobile Safari/537.36' },
  atob: (value) => Buffer.from(String(value), 'base64').toString('latin1'),
  btoa: (value) => Buffer.from(String(value), 'latin1').toString('base64'),
  setTimeout: windowMock.setTimeout
});

async function flush(times = 18) { for (let i = 0; i < times; i += 1) await tick(); }
async function emit(type, target, extra = {}) { for (const callback of listeners[type] || []) await callback({ target, ...extra }); }
function makeTarget(action, dataset = {}, extra = {}) {
  const target = {
    dataset: { ...(action ? { action } : {}), ...dataset }, disabled: false, tagName: 'BUTTON', style: {},
    classList: { contains() { return false; } },
    closest(selector) { return selector === '[data-action]' && target.dataset.action ? target : null; },
    ...extra
  };
  return target;
}
async function click(action, dataset = {}, extra = {}) {
  documentMock.activeElement = null;
  const target = makeTarget(action, dataset, extra);
  if (String(action || '').startsWith('chat-permission-')) {
    for (const callback of permissionListeners.click || []) await callback({ target });
  } else {
    await emit('click', target);
  }
  await flush();
}
async function clickFromIcon(action, dataset = {}) {
  const button = makeTarget(action, dataset);
  const icon = { classList: { contains() { return false; } }, closest(selector) { return selector === '[data-action]' ? button : null; } };
  documentMock.activeElement = null;
  await emit('click', icon);
  await flush();
}
async function clickBackdrop(className) {
  await emit('click', { classList: { contains: (name) => name === className } });
  await flush();
}
async function typeInput(id, value) {
  const node = nodes[id];
  assert.ok(node, `input ${id} should exist`);
  node.value = value;
  documentMock.activeElement = node;
  await emit('input', node);
  await flush(4);
}
function lastCall(name) {
  for (let i = log.length - 1; i >= 0; i -= 1) if (log[i].name === name) return log[i];
  return null;
}
function calls(name) { return log.filter((item) => item.name === name); }
function omitCategory(category) {
  const original = handlers['ui.scan.files'];
  handlers['ui.scan.files'] = async args => {
    const result = await original(args);
    if (args.mode === 'category' && args.category === category) {
      result.items = result.items.map(({ category: ignored, ...item }) => item);
    }
    return result;
  };
  return () => { handlers['ui.scan.files'] = original; };
}
function nodeHtml(id) { const node = nodes[id]; return node && node._updated ? node.innerHTML : markup; }
const homeHtml = () => nodeHtml('home-content');
const resultsHtml = () => nodeHtml('browse-results');
const viewerHtml = () => nodeHtml('viewer-slot');
async function sleep(ms) { await new Promise((resolve) => setTimeout(resolve, ms)); }
async function waitUntil(predicate, message, tries = 200) {
  for (let i = 0; i < tries; i += 1) {
    try { if (await predicate()) return; } catch { /* 重试轮询 */ }
    await sleep(5);
    await flush(2);
  }
  throw new Error(message);
}
async function waitActualScan() {
  for (let i = 0; i < 400; i += 1) {
    const current = await handlers['ui.scan.current']({});
    if (!current || current.state !== 'running') return current;
    await sleep(10);
  }
  throw new Error('actual scan did not finish');
}
async function runNextTimer(maxDelay = 900) {
  const eligible = [...timers.entries()].filter(([, timer]) => timer.ms <= maxDelay).sort((a, b) => a[1].ms - b[1].ms || a[0] - b[0]);
  assert.ok(eligible.length > 0, `expected timer <= ${maxDelay}`);
  const [id, timer] = eligible[0];
  timers.delete(id);
  await timer.fn();
  await flush();
}

test('built file manager: flat rows, native back, archive folders, byte pages, sorting, and mutations', async t => {
  tempRoot = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'csm-ui-real-')));
  t.after(() => fsp.rm(tempRoot, { recursive: true, force: true }));
  homeDir = path.join(tempRoot, 'root');
  await fsp.mkdir(path.join(homeDir, '项目'), { recursive: true });
  await fsp.mkdir(path.join(homeDir, 'Downloads'));
  await fsp.mkdir(path.join(homeDir, 'weixin'));
  await fsp.mkdir(path.join(homeDir, 'empty'));
  await fsp.writeFile(path.join(homeDir, '项目', 'main.js'), 'console.log(1);');
  await fsp.writeFile(path.join(homeDir, 'Downloads', 'report.txt'), 'report content');
  await fsp.writeFile(path.join(homeDir, 'weixin', 'photo.jpg'), 'jpeg-bytes');
  await fsp.writeFile(path.join(homeDir, 'note.txt'), '你好，真实文档\nline2');
  await fsp.writeFile(path.join(homeDir, 'readme.md'), '# 真实文档');
  await fsp.writeFile(path.join(homeDir, '.env'), 'A=1');
  await fsp.writeFile(path.join(homeDir, 'img.png'), tinyPng);
  await fsp.writeFile(path.join(homeDir, 'clip.mp4'), Buffer.alloc(64, 0x11));
  await fsp.writeFile(path.join(homeDir, 'song.mp3'), Buffer.alloc(32, 0x22));
  await fsp.writeFile(path.join(homeDir, 'archive.zip'), makeStoredZip([
    ['docs/', ''], ['docs/readme.txt', 'archive readme'], ['data.json', '{"ok":true}']
  ]));
  await fsp.writeFile(path.join(homeDir, 'lib.jar'), makeStoredZip([['META-INF/MANIFEST.MF', 'Manifest-Version: 1.0']]));
  await fsp.writeFile(path.join(homeDir, 'legacy.rar'), 'Rar!\x1a\x07\x02legacy');
  const binary = Buffer.alloc(1026);
  binary.set([0xba, 0xef], 1024);
  await fsp.writeFile(path.join(homeDir, 'unknown.bin'), binary);
  await fsp.writeFile(path.join(homeDir, 'app.apk'), makeStoredZip([
    ['AndroidManifest.xml', 'manifest'], ['classes.dex', 'dex']
  ]));
  await fsp.writeFile(path.join(homeDir, 'bundle.aab'), 'not-an-apk');
  await fsp.mkdir(path.join(tempRoot, '.cache'), { recursive: true });
  await fsp.writeFile(path.join(tempRoot, '.cache', 'blob.bin'), 'cache-bytes');

  await handlers['ui.scan.start']({ rootPath: tempRoot });
  const initialStatus = await waitActualScan();
  assert.equal(initialStatus.state, 'completed');

  prefs.set('container-space-manager:prefs:v2', JSON.stringify({ guideSeen: true, guideVersion: 4 }));
  vm.runInContext(main, context, { filename: 'dist/pages/main.js' });
  await flush(20);
  await waitUntil(() => homeHtml().includes('data-category="image" aria-label="图片，2"'), 'home did not load real data');
  assert.equal(renders > 0, true);
  assert.match(app.className, /theme-dark/);
  assert.match(homeHtml(), /data-category="video" aria-label="视频，1"/);
  assert.match(homeHtml(), /data-category="audio" aria-label="音频，1"/);
  assert.match(homeHtml(), /data-category="document" aria-label="文档，3"/);
  assert.match(homeHtml(), /data-category="archive" aria-label="压缩包，3"/);
  assert.match(homeHtml(), /data-category="package" aria-label="安装包，1"/);
  assert.doesNotMatch(homeHtml(), /data-category="download"|data-category="social"/);
  assert.match(homeHtml(), /容器内文件/);
  assert.ok(homeHtml().includes(`扫描范围 ${tempRoot} · 已索引 16 个文件`));
  assert.match(homeHtml(), /data-tool="empty"/);
  assert.match(homeHtml(), /data-tool="large"/);
  assert.match(homeHtml(), /data-tool="cache"/);
  assert.doesNotMatch(homeHtml(), /data-tool="analysis"|data-tool="hidden"|aria-label="空间分析"|aria-label="隐藏文件"/);
  assert.ok(homeHtml().includes(`v${require('../plugin.json').version}`));
  assert.equal(back(), false);
  assert.match(homeHtml(), /file-table-scroll[\s\S]+file-table-head[\s\S]+file-row/);
  assert.doesNotMatch(main, /csm-\S*backdrop|id="overlay-root"/);
  assert.doesNotMatch(homeHtml(), /455\.8 GB|372\.4 GB|可用 83\.4 GB/);
  assert.doesNotMatch(markup, /正在启动扫描/);
  assert.equal(lastCall('ui.scan.start'), null);
  assert.match(markup, /data-action="exit-plugin"/);
  assert.match(main, /function splitMap/);
  assert.match(main, /state\.analysis\.loading = true;\s+state\.analysis\.error = '';\s+await loadAnalysis\(\);/);
  assert.match(main, /id="analysis-map" class="space-strip"/);
  assert.match(main, /col-grip/);
  assert.match(main, /file-table-scroll/);
  assert.ok(require('../plugin.json').contributes.modelAccess);
  await click('confirm-rescan');
  assert.match(markup, /从容器根目录 \/ 重新扫描并替换当前索引/);
  await click('close-dialog');
  assert.equal(calls('ui.scan.start').length, 0);

  const parts = [...homeHtml().matchAll(/storage-seg tint-(\w+)" style="flex:(\d+) /g)];
  assert.deepEqual(parts.map(m => m[1]), ['purple', 'pink', 'yellow', 'blue', 'cyan', 'orange', 'slate']);
  assert.equal(parts.reduce((sum, m) => sum + Number(m[2]), 0), initialStatus.progress.logicalBytes);
  assert.match(homeHtml(), /category-grid[\s\S]*data-action="drawer-trash"/);
  await click('drawer-trash');
  await waitUntil(() => nodeHtml('page-content').includes('回收站为空'), 'home trash shortcut');
  await click('nav-home');

  // 设置分类主页与分类子页
  await clickFromIcon('open-drawer');
  assert.match(markup, /class="csm-sheet settings-home"/);
  assert.match(markup, /深色模式 · 冰川主题/);
  assert.match(markup, /subpage-settings/);
  assert.match(markup, /<h1>设置<\/h1>/);
  assert.match(markup, /open-settings-section[\s\S]*data-section="appearance"[\s\S]*data-section="scan"[\s\S]*data-section="files"[\s\S]*data-section="ai"[\s\S]*data-section="help"/);
  assert.doesNotMatch(markup, /更多设置/);
  assert.doesNotMatch(markup, /class="csm-drawer"/);
  await click('back');
  await click('nav-browse');
  await click('open-sheet', { sheet: 'location' });
  assert.match(markup, /无法在这里选择或扫描/);
  assert.match(markup, /data-action="choose-location"/);
  assert.doesNotMatch(markup, /data-path="[^"]*AiCodex/);
  assert.doesNotMatch(markup, /重新扫描当前范围/);
  await click('choose-location', { path: homeDir });
  await waitUntil(() => resultsHtml().includes('项目'), 'home location did not open without rescan');
  assert.equal(calls('ui.scan.start').length, 0);
  {
    const originalFilesHandler = handlers['ui.scan.files'];
    let releaseProject;
    handlers['ui.scan.files'] = async args => {
      if (args.mode === 'directory' && args.directoryPath === path.join(homeDir, '项目')) {
        await new Promise(resolve => { releaseProject = resolve; });
      }
      return originalFilesHandler(args);
    };
    try {
      const rendersBefore = renders;
      await click('open-entry', { path: path.join(homeDir, '项目') });
      assert.equal(renders, rendersBefore);
      assert.doesNotMatch(resultsHtml(), /loading-list/);
      assert.ok(resultsHtml().includes('项目'));
      assert.match(nodeHtml('browse-path-row'), /项目/);
      assert.ok(releaseProject);
      releaseProject();
      await waitUntil(() => resultsHtml().includes('main.js'), 'folder navigation did not load');
    } finally {
      handlers['ui.scan.files'] = originalFilesHandler;
    }
    await click('browse-goto', { path: homeDir });
    await waitUntil(() => resultsHtml().includes('Downloads'), 'breadcrumb navigation did not return home');
  }
  await click('nav-home');
  await clickFromIcon('open-drawer');
  assert.match(markup, /class="csm-sheet settings-home"/);
  await click('open-settings-section', { section: 'appearance' });
  assert.match(markup, /class="csm-sheet"/);
  assert.doesNotMatch(markup, /class="app-shell"|class="bottom-nav"/);
  assert.match(markup, /subpage-settings/);
  assert.match(markup, /浅色模式/);
  assert.equal(main.split('\n').filter(line => line.includes('data-action="ai-refresh-notes"') && line.includes("icon('aiNotes')")).length, 3);
  await click('close-sheet');
  assert.match(markup, /settings-home/);
  await click('open-settings-section', { section: 'ai' });
  assert.match(markup, /AI 只读分析/);
  assert.match(markup, /settings-fold/);
  await click('close-sheet');
  await click('close-sheet');
  assert.match(markup, /class="app-shell"/);

  // 新手引导：打开、上下步切换、跳页与跳转后记录已看
  await click('open-sheet', { sheet: 'settings' });
  await click('open-settings-section', { section: 'help' });
  await click('guide-open');
  assert.match(markup, /class="csm-sheet guide-page"/);
  assert.match(markup, /guide-header[\s\S]*data-action="guide-close"/);
  assert.match(markup, /1 \/ 13/);
  assert.match(markup, /欢迎使用容器空间管理/);
  await click('guide-next');
  assert.match(markup, /2 \/ 13/);
  assert.match(markup, /只扫描容器，不读取工作区/);
  await click('guide-prev');
  assert.match(markup, /1 \/ 13/);
  await click('guide-prev');
  assert.match(markup, /1 \/ 13/);
  await click('guide-step', { guideStep: '10' });
  assert.match(markup, /11 \/ 13/);
  assert.match(markup, /只读与执行两种模式/);
  await click('guide-step', { guideStep: '11' });
  assert.match(markup, /12 \/ 13/);
  assert.match(markup, /按习惯调整界面与行为/);
  assert.doesNotMatch(markup, /去对应页面看看|guide-jump/);
  await click('guide-step', { guideStep: '12' });
  assert.match(markup, /13 \/ 13/);
  assert.match(markup, /开始使用/);
  await click('guide-finish');
  assert.doesNotMatch(markup, /guide-page/);
  assert.match(markup, /class="app-shell"/);
  assert.equal(JSON.parse(prefs.get('container-space-manager:prefs:v2')).guideSeen, true);
  assert.equal((await handlers['ui.guide.get']({})).seen, true);

  // 图片分类与真实图片分片读取
  await click('open-category', { category: 'image' });
  await waitUntil(() => resultsHtml().includes('img.png') && resultsHtml().includes('photo.jpg'), 'image category did not load');
  assert.match(resultsHtml(), /data-thumb-kind="image"/);
  assert.match(resultsHtml(), /名称.*修改日期.*类型.*大小/);
  assert.match(resultsHtml(), /JPG \(1\).*PNG \(1\)/);
  await emit('change', { id: 'category-extension', value: 'PNG' });
  await flush();
  assert.match(resultsHtml(), /img\.png/);
  assert.doesNotMatch(resultsHtml(), /photo\.jpg/);
  await click('sort-column', { sort: 'type' });
  assert.equal(lastCall('ui.scan.files').args.extension, 'PNG');
  await emit('change', { id: 'category-extension', value: '' });
  await flush();
  assert.ok(resultsHtml().indexOf('photo.jpg') < resultsHtml().indexOf('img.png'));
  await click('sort-column', { sort: 'type' });
  assert.ok(resultsHtml().indexOf('photo.jpg') > resultsHtml().indexOf('img.png'));
  windowMock.scrollY = 348;
  const restoreImageCategory = omitCategory('image');
  await click('open-category', { category: 'image' });
  await waitUntil(() => resultsHtml().includes('img.png') && resultsHtml().includes('photo.jpg'), 'image listing without categories did not load');
  restoreImageCategory();
  await click('open-entry', { path: path.join(homeDir, 'img.png') });
  assert.equal(windowMock.scrollY, 0);
  assert.match(markup, /class="detail-page"/);
  await waitUntil(() => viewerHtml().includes('viewer-image'), 'image viewer did not render');
  const pluginVersion = require('../plugin.json').version.replace(/\./g, '\\.');
  assert.match(viewerHtml(), new RegExp(`v${pluginVersion} · ready`));
  assert.match(viewerHtml(), /<img class="viewer-image" src="blob:real-\d+"/);
  assert.doesNotMatch(viewerHtml(), /viewer-image-canvas/);
  const imageBlob = [...urlBlobs.entries()].find(([, blob]) => blob.type === 'image/png')?.[0];
  assert.ok(imageBlob);
  assert.equal(back(), true);
  assert.ok(revoked.has(imageBlob));
  assert.equal(windowMock.scrollY, 348);

  // 图片查看不依赖 createImageBitmap，真实 WebView 只需支持普通图片节点
  context.createImageBitmap = undefined;
  await click('open-entry', { path: path.join(homeDir, 'img.png') });
  await waitUntil(() => /<img class="viewer-image" src="blob:real-\d+"/.test(viewerHtml()), 'native image viewer did not render');
  const nativeImageBlob = [...urlBlobs.keys()].find(url => !revoked.has(url));
  assert.ok(nativeImageBlob);
  await click('close-detail');
  assert.ok(revoked.has(nativeImageBlob));
  context.createImageBitmap = mockCreateImageBitmap;


  // 视频/音频真实分片读取
  await click('nav-home');
  const restoreVideoCategory = omitCategory('video');
  await click('open-category', { category: 'video' });
  await waitUntil(() => resultsHtml().includes('clip.mp4'), 'video category did not load');
  restoreVideoCategory();
  await click('open-entry', { path: path.join(homeDir, 'clip.mp4') });
  await waitUntil(() => viewerHtml().includes('viewer-video'), 'video viewer did not render');
  const videoBlob = viewerHtml().match(/src="(blob:real-\d+)"/)?.[1];
  assert.ok(videoBlob);
  assert.equal(urlBlobs.get(videoBlob).type, 'video/mp4');
  await click('close-detail');
  await click('nav-home');
  await click('open-category', { category: 'audio' });
  await waitUntil(() => resultsHtml().includes('song.mp3'), 'audio category did not load');
  await click('open-entry', { path: path.join(homeDir, 'song.mp3') });
  await waitUntil(() => viewerHtml().includes('viewer-audio'), 'audio viewer did not render');
  await click('close-detail');

  // 文档：txt 与 md 真实解析
  await click('nav-home');
  const restoreDocumentCategory = omitCategory('document');
  await click('open-category', { category: 'document' });
  await waitUntil(() => resultsHtml().includes('note.txt') && resultsHtml().includes('readme.md'), 'document category did not load');
  restoreDocumentCategory();
  assert.doesNotMatch(resultsHtml(), /main\.js|\.env/);
  await click('open-entry', { path: path.join(homeDir, 'note.txt') });
  await waitUntil(() => viewerHtml().includes('你好，真实文档'), 'text document viewer did not render');
  await click('close-detail');

  // 压缩包：zip 列表、rar 提示
  await click('nav-home');
  const restoreArchiveCategory = omitCategory('archive');
  await click('open-category', { category: 'archive' });
  await waitUntil(() => resultsHtml().includes('archive.zip') && resultsHtml().includes('lib.jar'), 'archive category did not load');
  restoreArchiveCategory();
  await click('open-entry', { path: path.join(homeDir, 'archive.zip') });
  await waitUntil(() => viewerHtml().includes('data-folder="docs/"'), 'archive listing did not render');
  assert.match(viewerHtml(), /共 3 项/);
  assert.doesNotMatch(viewerHtml(), /docs\/readme.txt/);
  await click('archive-folder', { folder: 'docs/' });
  assert.match(viewerHtml(), /data-name="docs\/readme.txt"/);
  await click('archive-entry', { name: 'docs/readme.txt' });
  await waitUntil(() => viewerHtml().includes('archive readme'), 'entry content missing');
  assert.equal(back(), true);
  assert.match(viewerHtml(), /data-name="docs\/readme.txt"/);
  assert.equal(back(), true);
  assert.match(viewerHtml(), /data-folder="docs\/"/);
  await click('close-detail');
  await click('open-entry', { path: path.join(homeDir, 'legacy.rar') });
  await waitUntil(() => viewerHtml().includes('文件头'), 'invalid archive message missing');
  await click('close-detail');

  // 安装包只包含 APK，并可查看包内目录
  await click('nav-home');
  await click('open-category', { category: 'package' });
  await waitUntil(() => resultsHtml().includes('app.apk'), 'package category did not load');
  assert.doesNotMatch(resultsHtml(), /bundle\.aab|lib\.jar|classes\.dex/);
  await click('open-entry', { path: path.join(homeDir, 'app.apk') });
  await waitUntil(() => viewerHtml().includes('AndroidManifest.xml'), 'apk listing did not render');
  assert.match(viewerHtml(), /安装包内容/);
  await click('close-detail');

  // 默认浏览目录是容器 home，不包含手机工作区
  await click('nav-home');
  await click('nav-browse');
  await waitUntil(() => resultsHtml().includes('项目') && lastCall('ui.scan.files')?.args.directoryPath === homeDir, 'home directory listing did not load');
  assert.equal(lastCall('ui.scan.files').args.directoryPath, homeDir);
  assert.doesNotMatch(resultsHtml(), /workspace-shared-phone/);
  assert.match(resultsHtml(), /名称.*修改日期.*类型.*大小/);

  const titles = () => [...resultsHtml().matchAll(/<bdi class="entry-title">([^<]*)<\/bdi>/g)].map(m => m[1]);
  const initial = titles();
  assert.equal(lastCall('ui.scan.files').args.foldersFirst, true);
  assert.deepEqual(initial.slice(0, 4).sort(), ['Downloads', 'empty', 'weixin', '项目']);
  const pendingSort = click('sort-column', { sort: 'name' });
  assert.deepEqual(titles(), initial);
  await pendingSort;
  assert.equal(lastCall('ui.scan.files').args.reverse, true);
  assert.deepEqual(titles(), [...initial.slice(0, 4).reverse(), ...initial.slice(4).reverse()]);
  await click('sort-column', { sort: 'size' });
  assert.equal(titles()[4], 'unknown.bin');
  await click('sort-column', { sort: 'size' });
  assert.equal(titles().at(-1), 'unknown.bin');
  await click('open-entry', { path: path.join(homeDir, 'unknown.bin') });
  await waitUntil(() => viewerHtml().includes('00000000  00 00'), 'binary file did not fall back to hex');
  await click('view-hex', { offset: '1024' });
  await waitUntil(() => viewerHtml().includes('00000400  ba ef'), 'second byte page missing');
  await click('close-detail');
  await click('open-entry-more', { path: path.join(homeDir, 'unknown.bin') });
  assert.match(markup, /class="csm-sheet context-menu"/);
  await click('entry-menu-details', { path: path.join(homeDir, 'unknown.bin') });
  assert.doesNotMatch(viewerHtml(), /hex-content/);
  await click('rename');
  assert.match(markup, /csm-dialog-panel/);
  assert.equal(back(), true);
  assert.match(markup, /detail-page/);
  assert.equal(back(), true);
  assert.equal(calls('ui.files.rename').length, 0);

  const originalJob = (await handlers['ui.scan.current']({})).jobId;
  const targetFile = path.join(homeDir, 'unknown.bin');
  for (const action of ['restore', 'purge']) {
    await click('open-entry-more', { path: targetFile });
    await click('entry-menu-trash', { path: targetFile });
    await click('confirm-dialog');
    await waitUntil(() => !fs.existsSync(targetFile) && markup.includes('browse-results') && !resultsHtml().includes('unknown.bin'), 'trashed file remained visible');
    await click('drawer-trash');
    await waitUntil(() => nodeHtml('page-content').includes('data-action="trash-item-open"'), 'trash listing missing');
    assert.match(nodeHtml('page-content'), /file-table-scroll[\s\S]*file-table-head[\s\S]*名称[\s\S]*修改日期[\s\S]*类型[\s\S]*大小/);
    const id = nodeHtml('page-content').match(/data-trash-id="([^"]+)"/)[1];
    await click('trash-item-open', { id });
    assert.match(markup, /class="csm-sheet context-menu"/);
    assert.match(markup, /恢复到原位置/);
    assert.match(markup, /永久删除/);
    await click(action, { id });
    if (action === 'purge') await typeInput('dialog-input', '永久删除');
    await click('confirm-dialog');
    await waitUntil(() => nodeHtml('page-content').includes('回收站为空'), 'trash item did not disappear');
    assert.equal(calls(`ui.trash.${action}`).length, 1);
    assert.equal(fs.existsSync(targetFile), action === 'restore');
    if (action === 'restore') {
      await click('nav-browse');
      await waitUntil(() => resultsHtml().includes('unknown.bin'), 'restored file not visible');
    } else {
      await click('nav-home');
      await waitUntil(() => markup.includes('我的文件'), 'home missing after purge');
      await click('nav-browse');
      await waitUntil(() => resultsHtml().includes('项目'), 'directory missing after purge');
      assert.doesNotMatch(resultsHtml(), /unknown\.bin/);
    }
    assert.equal(calls('ui.scan.start').length, 0);
    assert.equal((await handlers['ui.scan.current']({})).jobId, originalJob);
  }

  // 新建文件夹（真实写入、真实重新扫描）
  const beforeCreateJob = (await handlers['ui.scan.current']({})).jobId;
  await click('open-sheet', { sheet: 'create' });
  await click('create-type', { kind: 'folder' });
  await typeInput('dialog-input', 'newdir');
  await click('confirm-dialog');
  await waitUntil(() => fs.existsSync(path.join(homeDir, 'newdir')), 'new directory was not created');
  assert.equal((await fsp.stat(path.join(homeDir, 'newdir'))).isDirectory(), true);
  await waitUntil(() => !markup.includes('csm-dialog-panel') && resultsHtml().includes('newdir'), 'new directory not shown after targeted refresh');
  const createdMatch = resultsHtml().match(/data-path="([^"]*newdir[^"]*)"/);
  assert.ok(createdMatch, `newdir row missing after create; markup=${resultsHtml().slice(0, 240)}`);
  assert.equal((await handlers['ui.scan.current']({})).jobId, beforeCreateJob);

  // 重名创建错误留在对话框
  await click('open-sheet', { sheet: 'create' });
  await click('create-type', { kind: 'folder' });
  await typeInput('dialog-input', 'newdir');
  await click('confirm-dialog');
  await waitUntil(() => markup.includes('csm-dialog-error'), 'duplicate create error was not shown');
  assert.match(markup, /目标路径已存在/);
  await click('close-dialog');

  // 重命名只刷新受影响目录，不启动完整扫描
  const beforeRenameJob = (await handlers['ui.scan.current']({})).jobId;
  const renameFrom = path.join(homeDir, 'newdir');
  const newdirMatch = resultsHtml().match(/data-path="([^"]*newdir[^"]*)"/);
  const newdirIndex = resultsHtml().indexOf('newdir');
  assert.equal(newdirMatch?.[1], renameFrom, `newdir path mismatch: ${newdirMatch?.[1]} vs ${renameFrom} snippet=${resultsHtml().slice(Math.max(0, newdirIndex - 180), newdirIndex + 180)}`);
  await click('open-entry-more', { path: renameFrom });
  assert.match(markup, /class="csm-sheet context-menu"/);
  await click('entry-menu-rename', { path: renameFrom });
  assert.match(markup, /class="csm-dialog-panel"/);
  await typeInput('dialog-input', 'renamedir');
  await click('confirm-dialog');
  await waitUntil(() => !markup.includes('csm-dialog-panel') && fs.existsSync(path.join(homeDir, 'renamedir')) && resultsHtml().includes('renamedir') && !resultsHtml().includes('newdir'), 'rename did not update listing');
  assert.equal((await handlers['ui.scan.current']({})).jobId, beforeRenameJob);
  assert.equal(calls('ui.scan.start').length, 0);

  // 移动对话框：目录选择器可进入子目录并选中目标目录
  const readmeForMove = path.join(homeDir, 'readme.md');
  const renamedDir = path.join(homeDir, 'renamedir');
  await click('open-entry-more', { path: readmeForMove });
  await click('entry-menu-move', { path: readmeForMove });
  assert.match(markup, /浏览选择目录/);
  await click('picker-open');
  await waitUntil(() => markup.includes(`data-action="picker-goto" data-path="${renamedDir}"`), 'picker root list missing renamedir');
  await click('picker-goto', { path: renamedDir });
  await waitUntil(() => markup.includes('class="picker-path"') && markup.includes(renamedDir), 'picker did not enter renamedir');
  assert.equal(extractInputValue(markup, 'dialog-input'), renamedDir);
  await click('picker-choose');
  assert.equal(extractInputValue(markup, 'dialog-input'), renamedDir);
  await click('close-dialog');
  assert.equal(fs.existsSync(readmeForMove), true);

  // 真实搜索与空目录视图
  await click('open-search');
  await typeInput('browse-search-input', 'note');
  await runNextTimer(300);
  await waitUntil(() => resultsHtml().includes('note.txt'), 'search did not return note.txt');
  await click('close-search');
  await click('nav-home');
  await waitUntil(() => markup.includes('我的文件'), 'home did not render');
  await click('quick-tool', { tool: 'empty' });
  await waitUntil(() => resultsHtml().includes('renamedir') && lastCall('ui.scan.files')?.args.mode === 'empty', 'empty listing did not load');
  assert.match(resultsHtml(), /empty/);
  assert.match(resultsHtml(), /class="cleanup-bar"[\s\S]*AI 分析全部[\s\S]*全部移入回收站/);
  assert.match(resultsHtml(), /先移入各自目录旁的回收站/);
  await click('clean-empty-all');
  assert.match(markup, /class="csm-dialog-panel"/);
  assert.match(markup, /空目录移入回收站？/);
  assert.match(markup, /确实为空的目录/);
  assert.match(markup, /隐藏回收站/);
  assert.doesNotMatch(markup, /data-action="confirm-dialog"[^>]*disabled/);
  await click('confirm-dialog');
  await waitUntil(() => !fs.existsSync(path.join(homeDir, 'renamedir')) && !fs.existsSync(path.join(homeDir, 'empty')) && calls('ui.files.cleanEmpty').length === 1, 'empty cleanup did not move dirs to trash');
  await waitUntil(() => nodeHtml('browse-results').includes('没有可清理的空目录'), 'empty list did not refresh after cleanup');
  assert.match(nodeHtml('browse-results'), /已把 2 个空目录移入回收站/);
  assert.match(nodeHtml('browse-results'), /data-action="open-trash"/);
  const emptyTrashDirectory = path.join(homeDir, '.container-space-trash');
  assert.equal(fs.existsSync(emptyTrashDirectory), true);
  assert.ok(fs.readdirSync(emptyTrashDirectory).some(name => name.endsWith('.item')));

  // 缓存清理：快捷工具进入、输入确认后永久删除
  await click('nav-home');
  await waitUntil(() => markup.includes('我的文件'), 'home did not render before cache cleanup');
  await click('quick-tool', { tool: 'cache' });
  await waitUntil(() => resultsHtml().includes('.cache') && lastCall('ui.scan.files')?.args.mode === 'cache', 'cache listing did not load');
  assert.match(resultsHtml(), /class="cleanup-bar"[\s\S]*AI 分析全部[\s\S]*全部移入回收站/);
  assert.match(resultsHtml(), /缓存目录/);
  await click('clean-cache-all');
  assert.match(markup, /缓存目录移入回收站？/);
  assert.match(markup, /移到各自目录旁的隐藏回收站/);
  assert.match(markup, /不会立即永久删除/);
  assert.doesNotMatch(markup, /输入“清理缓存”以继续|data-action="confirm-dialog"[^>]*disabled/);
  await click('confirm-dialog');
  await waitUntil(() => !fs.existsSync(path.join(tempRoot, '.cache')) && calls('ui.files.cleanCache').length === 1, 'cache cleanup did not move cache dir');
  await waitUntil(() => nodeHtml('browse-results').includes('没有可清理的缓存目录'), 'cache list did not refresh after cleanup');
  assert.match(nodeHtml('browse-results'), /已把 1 个缓存目录移入回收站/);
  const cacheTrashDirectory = path.join(tempRoot, '.container-space-trash');
  assert.equal(fs.existsSync(cacheTrashDirectory), true);
  assert.ok(fs.readdirSync(cacheTrashDirectory).some(name => name.endsWith('.item')));

  // 真实空间分析
  await click('nav-home');
  await waitUntil(() => markup.includes('我的文件'), 'home did not render before analysis');
  await click('storage-analysis');
  await waitUntil(() => nodeHtml('analysis-map').includes('treemap-cell'), 'analysis treemap did not render');
  assert.match(markup, /存储分析/);
  assert.match(nodeHtml('analysis-map'), /tile-grid[^>]*><i style=/);
  assert.match(nodeHtml('analysis-map'), /tile-copy.*<small>/);
  assert.equal(lastCall('ui.scan.view').args.directoryPath, tempRoot);

  assert.match(nodeHtml('analysis-results'), /file-table-head/);

  // 多选模式：菜单进入多选、点击切换、批量移入回收站
  await click('nav-browse');
  await waitUntil(() => resultsHtml().includes('note.txt') && resultsHtml().includes('readme.md'), 'root listing missing for multi-select');
  const notePath = path.join(homeDir, 'note.txt');
  const readmePath = path.join(homeDir, 'readme.md');
  await click('open-entry-more', { path: notePath });
  await click('entry-menu-select', { path: notePath });
  assert.match(markup, /class="topbar selection-topbar"/);
  assert.match(markup, /class="selection-bar"/);
  assert.match(markup, /已选 1 项/);
  await click('open-entry', { path: readmePath });
  await click('open-entry', { path: notePath });
  await click('open-entry', { path: notePath });
  assert.match(markup, /已选 2 项/);
  await click('selection-trash');
  assert.match(markup, /class="csm-dialog-panel"/);
  await click('confirm-dialog');
  await waitUntil(() => !markup.includes('csm-dialog-panel') && markup.includes('img.png')
    && !markup.includes('note.txt') && !markup.includes('readme.md'), 'batch trash did not update listing');
  assert.equal(fs.existsSync(notePath), false);
  assert.equal(fs.existsSync(readmePath), false);
  assert.doesNotMatch(markup, /selection-topbar/);
  assert.equal(calls('ui.files.trash').length >= 4, true);

  // 浏览页复制、粘贴、剪切（移动），支持同名自动改名与剪贴板栏。
  const imgSource = path.join(homeDir, 'img.png');
  await click('open-entry-more', { path: imgSource });
  await click('entry-menu-select', { path: imgSource });
  assert.match(markup, /data-action="selection-copy"/);
  assert.match(markup, /data-action="selection-cut"/);
  await click('selection-copy');
  await waitUntil(() => markup.includes('class="clipboard-bar"') && markup.includes('已复制 1 项') && !markup.includes('selection-topbar'), 'copy did not set clipboard');
  const downloadsDir = path.join(homeDir, 'Downloads');
  await click('open-entry', { path: downloadsDir });
  await waitUntil(() => resultsHtml().includes('report.txt'), 'Downloads did not open for paste');
  await click('clipboard-paste');
  await waitUntil(() => fs.existsSync(path.join(downloadsDir, 'img.png')) && resultsHtml().includes('entry-title">img.png'), 'paste copy did not create file');
  assert.deepEqual(fs.readFileSync(path.join(downloadsDir, 'img.png')), fs.readFileSync(imgSource));
  assert.match(markup, /class="clipboard-bar"/);
  assert.match(markup, /已复制 1 项/);

  const pastedImg = path.join(downloadsDir, 'img.png');
  await click('open-entry-more', { path: pastedImg });
  await click('entry-menu-select', { path: pastedImg });
  await click('selection-copy');
  await waitUntil(() => markup.includes('已复制 1 项') && !markup.includes('selection-topbar'), 'second copy did not set clipboard');
  await click('clipboard-paste');
  await waitUntil(() => fs.existsSync(path.join(downloadsDir, 'img (1).png')) && resultsHtml().includes('entry-title">img (1).png'), 'same-dir paste did not auto rename');
  await click('clipboard-clear');
  await waitUntil(() => !markup.includes('class="clipboard-bar"'), 'clipboard bar did not clear');

  const reportSource = path.join(downloadsDir, 'report.txt');
  await click('open-entry-more', { path: reportSource });
  await click('entry-menu-select', { path: reportSource });
  await click('selection-cut');
  await waitUntil(() => markup.includes('class="clipboard-bar"') && markup.includes('已剪切 1 项'), 'cut did not set clipboard');
  await click('browse-goto', { path: homeDir });
  await waitUntil(() => resultsHtml().includes('Downloads') && resultsHtml().includes('项目'), 'breadcrumb did not return to home dir');
  assert.match(markup, /class="clipboard-bar"/);
  const projectDir = path.join(homeDir, '项目');
  await click('open-entry', { path: projectDir });
  await waitUntil(() => resultsHtml().includes('main.js'), 'project dir did not open for cut paste');
  await click('clipboard-paste');
  await waitUntil(() => !fs.existsSync(reportSource) && fs.existsSync(path.join(projectDir, 'report.txt')) && resultsHtml().includes('entry-title">report.txt'), 'cut paste did not move file');
  assert.equal(fs.readFileSync(path.join(projectDir, 'report.txt'), 'utf8'), 'report content');
  await waitUntil(() => !markup.includes('class="clipboard-bar"'), 'cut clipboard did not clear after paste');

  // 回收站采用与浏览页相同的文件表格，并支持排序、多选恢复与批量永久删除。
  await click('drawer-trash');
  await waitUntil(() => nodeHtml('page-content').includes('data-action="trash-item-open"') && nodeHtml('page-content').includes('file-table-head'), 'trash table did not render');
  const trashPageHtmlNow = () => nodeHtml('page-content');
  assert.match(trashPageHtmlNow(), /file-table-scroll[\s\S]*file-table-head[\s\S]*名称[\s\S]*修改日期[\s\S]*类型[\s\S]*大小/);
  assert.doesNotMatch(trashPageHtmlNow(), /class="[^"]*trash-card/);
  assert.match(trashPageHtmlNow(), /data-action="open-trash-more"/);
  const scanCallsBeforeTrashSort = calls('ui.scan.files').length;
  await click('sort-column', { sort: 'name' });
  assert.equal(calls('ui.scan.files').length, scanCallsBeforeTrashSort);
  assert.match(trashPageHtmlNow(), /名称 ↑/);

  const trashBefore = (await handlers['ui.trash.list']({})).items;
  const noteTrash = trashBefore.find(item => item.originalPath === notePath);
  const readmeTrash = trashBefore.find(item => item.originalPath === readmePath);
  assert.ok(noteTrash && readmeTrash);
  await click('trash-item-open', { id: noteTrash.id });
  assert.match(markup, /class="csm-sheet context-menu"/);
  assert.match(markup, /恢复到原位置/);
  assert.match(markup, /多选/);
  await click('trash-start-select', { id: noteTrash.id });
  await waitUntil(() => markup.includes('class="topbar selection-topbar"') && markup.includes('已选 1 项') && markup.includes('恢复所选'), 'trash selection did not start');
  await click('trash-item-open', { id: readmeTrash.id });
  await waitUntil(() => markup.includes('已选 2 项') && markup.includes('data-action="trash-selection-restore"') && markup.includes('data-action="trash-selection-purge"'), 'trash multi selection did not update');
  await click('trash-selection-restore');
  assert.match(markup, /恢复所选项目？/);
  await click('confirm-dialog');
  await waitUntil(() => fs.existsSync(notePath) && fs.existsSync(readmePath) && !markup.includes('selection-topbar'), 'batch restore did not restore files');
  const restoredIds = new Set([noteTrash.id, readmeTrash.id]);
  assert.ok(!(await handlers['ui.trash.list']({})).items.some(item => restoredIds.has(item.id)));
  assert.ok(!trashPageHtmlNow().includes(`data-trash-id="${noteTrash.id}"`));
  assert.ok(!trashPageHtmlNow().includes(`data-trash-id="${readmeTrash.id}"`));

  const trashAfterRestore = (await handlers['ui.trash.list']({})).items;
  const purgeTargets = [
    trashAfterRestore.find(item => item.originalPath === path.join(homeDir, 'renamedir')),
    trashAfterRestore.find(item => item.originalPath === path.join(homeDir, 'empty'))
  ].filter(Boolean);
  assert.equal(purgeTargets.length, 2);
  await click('open-trash-more', { id: purgeTargets[0].id });
  await click('trash-start-select', { id: purgeTargets[0].id });
  await waitUntil(() => markup.includes('已选 1 项'), 'trash selection via more button did not start');
  await click('trash-item-open', { id: purgeTargets[1].id });
  await waitUntil(() => markup.includes('已选 2 项'), 'second trash item not selected');
  const purgeCallsBefore = calls('ui.trash.purge').length;
  await click('trash-selection-purge');
  assert.match(markup, /永久删除所选？/);
  assert.match(markup, /data-action="confirm-dialog"[^>]*disabled/);
  await typeInput('dialog-input', '永久删除');
  await click('confirm-dialog');
  await waitUntil(() => calls('ui.trash.purge').length - purgeCallsBefore === 2 && !markup.includes('selection-topbar') && !markup.includes('csm-dialog-panel'), 'batch purge did not delete selected dirs');
  assert.equal(calls('ui.trash.purge').length - purgeCallsBefore, 2);
  assert.ok(!(await handlers['ui.trash.list']({})).items.some(item => purgeTargets.some(target => target.id === item.id)));
  assert.ok(!trashPageHtmlNow().includes(`data-trash-id="${purgeTargets[0].id}"`));

  // 受保护的插件目录允许查看图片内容，但仍不能修改。
  const previousHome = process.env.HOME;
  process.env.HOME = tempRoot;
  try {
    const protectedDir = path.join(tempRoot, '.aicode', 'shots');
    await fsp.mkdir(protectedDir, { recursive: true });
    await fsp.writeFile(path.join(protectedDir, 'protected.png'), tinyPng);
    await handlers['ui.scan.refreshDirectory']({ directoryPath: tempRoot, force: true });
    await click('choose-location', { path: tempRoot });
    await waitUntil(() => resultsHtml().includes('.aicode'), 'protected directory did not appear');
    await click('open-entry', { path: path.join(tempRoot, '.aicode') });
    await waitUntil(() => resultsHtml().includes('shots'), 'protected .aicode did not open');
    await click('open-entry', { path: protectedDir });
    await waitUntil(() => resultsHtml().includes('protected.png'), 'protected shots did not open');
    await click('open-entry', { path: path.join(protectedDir, 'protected.png') });
    await waitUntil(() => viewerHtml().includes('viewer-image'), 'protected image viewer did not render');
    assert.match(markup, /系统或插件目录受保护，内容可查看，但不能修改/);
    assert.match(markup, /data-action="rename"[^>]*disabled/);
    assert.match(markup, /data-action="trash"[^>]*disabled/);
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
  }
  t.diagnostic(`built page + handlers: ${renders} renders, ${log.length} calls`);
});

test('scan selection, expansion with warnings and polling survive delayed bridge replies', async t => {
  for (const key of Object.keys(listeners)) delete listeners[key];
  timers.clear();
  prefs.clear();
  log.length = 0;
  const savedInvoke = windowMock.aicode.invoke;
  t.after(() => { windowMock.aicode.invoke = savedInvoke; });
  let releaseCurrent, releasePreference, releaseRefresh;
  const current = new Promise(resolve => { releaseCurrent = resolve; });
  const preference = new Promise(resolve => { releasePreference = resolve; });
  const refresh = new Promise(resolve => { releaseRefresh = resolve; });
  const progress = { scannedEntries: 2, errorCount: 1, foldedCount: 1, fileCount: 1, directoryCount: 1 };
  let status = null;
  let failStart = true;
  windowMock.aicode.invoke = async (name, args = {}) => {
    log.push({ name, args });
    if (name === 'ui.guide.get') return { seen: true, version: 4 };
    if (name === 'ui.guide.set') return { seen: true, version: 4 };
    if (name === 'ui.notes.list') return { notes: {} };
    if (name === 'ui.prefs.get') return { fastScan: false };
    if (name === 'ui.prefs.set') return preference;
    if (name === 'ui.scan.current') return current;
    if (name === 'ui.scan.status') return status;
    if (name === 'ui.scan.start') {
      if (failStart) { failStart = false; throw new Error('启动失败'); }
      status = { jobId: status ? 'second' : 'first', rootPath: '/', state: 'running', indexRevision: 0, progress };
      return status;
    }
    if (name === 'ui.scan.refreshDirectory') return refresh;
    if (name === 'ui.scan.expand') return status = { ...status, state: 'running' };
    if (name === 'ui.scan.cancel') return status = { ...status, state: 'cancelled' };
    if (name === 'ui.home') return { status, loaded: true };
    throw new Error(`Unexpected call ${name}`);
  };
  vm.runInContext(main, context, { filename: 'dist/pages/main.js' });
  await flush();
  assert.doesNotMatch(markup, /app-shell|bottom-nav/);
  releaseCurrent(null);
  await flush();
  assert.match(markup, /subpage-scan-start/);
  assert.equal(JSON.parse(prefs.get('container-space-manager:prefs:v2')).fastScan, false);
  await click('start-quick-scan');
  await click('start-full-scan');
  assert.deepEqual(calls('ui.prefs.set').map(c => c.args.fastScan), [true]);
  assert.match(markup, /data-action="start-full-scan" disabled/);
  releasePreference({ fastScan: true });
  await flush();
  assert.match(markup, /subpage-scan-start/);
  assert.doesNotMatch(markup, /data-action="start-quick-scan" disabled/);
  await click('start-quick-scan');
  assert.equal(calls('ui.scan.start').length, 2);
  assert.equal(lastCall('ui.scan.start').args.fast, true);
  status = { ...status, state: 'completed', indexRevision: 1 };
  await runNextTimer();
  assert.match(nodeHtml('scan-chip'), /1 项不可读/);
  assert.match(nodeHtml('scan-chip'), /data-action="expand-scan"/);
  await click('expand-scan');
  assert.equal(lastCall('ui.scan.expand').args.jobId, 'first');
  status = { ...status, state: 'completed', indexRevision: 2, progress: { ...progress, foldedCount: 0 } };
  await runNextTimer(1500);
  await runNextTimer(1500);
  assert.equal(lastCall('ui.scan.refreshDirectory').args.jobId, 'first');
  await click('confirm-rescan');
  await click('confirm-dialog');
  await runNextTimer(0);
  releaseRefresh({ revision: 2, changed: false });
  await flush();
  if (lastCall('ui.scan.status').args.jobId !== 'second') await runNextTimer();
  assert.equal(lastCall('ui.scan.status').args.jobId, 'second');
  await click('cancel-scan');
  await runNextTimer();
  assert.match(nodeHtml('scan-chip'), /已取消/);
  assert.equal([...timers.values()].some(timer => timer.ms <= 1500), false);
});

test('settings survive WebView recreation without localStorage and stale model queries', async t => {
  const storage = windowMock.localStorage;
  const originalModel = windowMock.aicode.model;
  t.after(() => {
    windowMock.localStorage = storage;
    windowMock.aicode.model = originalModel;
  });
  windowMock.localStorage = {
    getItem() { throw new Error('storage unavailable'); },
    setItem() { throw new Error('storage unavailable'); }
  };
  let releaseOldModels;
  windowMock.aicode.model = {
    async listProviders() { return { providers: [{ id: 'first' }, { id: 'second' }] }; },
    async listModels({ providerId }) {
      if (providerId === 'first') return new Promise(resolve => { releaseOldModels = resolve; });
      return { models: [{ id: 'default-model' }, { name: 'preferred-model' }] };
    }
  };
  async function reopen() {
    for (const key of Object.keys(listeners)) delete listeners[key];
    timers.clear();
    app.innerHTML = '';
    vm.runInContext(main, context, { filename: 'dist/pages/main.js' });
    await waitUntil(() => markup.includes('app-shell') && !markup.includes('guide-page'), 'home did not open');
    await click('open-sheet', { sheet: 'settings' });
  }
  await reopen();
  await click('open-settings-section', { section: 'appearance' });
  await click('toggle-theme');
  await click('set-optical-theme', { theme: 'ice' });
  await click('close-sheet');
  await click('open-settings-section', { section: 'scan' });
  await click('toggle-fast-scan');
  await click('close-sheet');
  await click('open-settings-section', { section: 'files' });
  await click('toggle-notes-expanded');
  await click('column-order-up', { column: 'size' });
  await click('open-sheet', { sheet: 'customize' });
  await click('toggle-quick-category', { category: 'image' });
  await click('close-sheet');
  assert.match(markup, /data-action="open-sheet" data-sheet="customize"/);
  await click('close-sheet');
  await click('open-settings-section', { section: 'ai' });
  await click('load-ai-settings');
  await waitUntil(() => releaseOldModels, 'first model request did not start');
  await emit('change', { id: 'ai-provider', value: 'second' });
  await waitUntil(() => markup.includes('value="second" selected'), 'second provider not selected');
  await emit('change', { id: 'ai-model', value: 'preferred-model' });
  await click('toggle-ai-notes-auto');
  releaseOldModels({ models: [{ id: 'outdated-model' }] });
  await flush();
  assert.doesNotMatch(markup, /outdated-model/);
  assert.deepEqual(await handlers['ui.prefs.get']({}), {
    theme: 'light', fastScan: false, aiNotesAuto: true, aiNotesExpanded: false,
    quickHidden: ['image'], columnOrder: ['name', 'date', 'size', 'type'],
    aiProviderId: 'second', aiModel: 'preferred-model', opticalTheme: 'ice'
  });
  await reopen();
  assert.match(app.className, /theme-light/);
  await click('open-settings-section', { section: 'ai' });
  await waitUntil(() => markup.includes('value="preferred-model" selected'), 'preferred model not restored');
  assert.match(markup, /data-action="toggle-ai-notes-auto" role="switch" aria-checked="true"/);
  await click('close-sheet');
  await click('open-settings-section', { section: 'files' });
  assert.match(markup, /data-action="toggle-notes-expanded" role="switch" aria-checked="false"/);
  assert.match(markup, /已隐藏 1 项/);
  assert.match(markup, /column-order-name">大小<.*column-order-name">类型</);
  await click('close-sheet');
  await click('open-settings-section', { section: 'scan' });
  assert.match(markup, /data-action="toggle-fast-scan" role="switch" aria-checked="false"/);
  await click('close-sheet');
  await click('open-settings-section', { section: 'appearance' });
  assert.match(markup, /data-theme="ice" aria-label="冰川" title="冰川" aria-pressed="true"/);
  await click('close-sheet');
});

test('cleanup AI analysis, chat read-only/execute modes, and edge swipe guard', async t => {
  const aiRoot = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'csm-ui-ai-')));
  t.after(() => fsp.rm(aiRoot, { recursive: true, force: true }));
  tempRoot = aiRoot;
  homeDir = aiRoot;
  const victim = path.join(aiRoot, 'victim');
  const victimFile = path.join(victim, 'file.txt');
  const proposeFile = path.join(aiRoot, 'propose-me.txt');
  const cacheA = path.join(aiRoot, 'work', '.cache');
  const cacheB = path.join(aiRoot, 'project', 'cache');
  await fsp.mkdir(victim, { recursive: true });
  await fsp.writeFile(victimFile, 'bye');
  await fsp.writeFile(proposeFile, 'propose');
  await fsp.mkdir(cacheA, { recursive: true });
  await fsp.writeFile(path.join(cacheA, 'blob'), 'cache-a');
  await fsp.mkdir(cacheB, { recursive: true });
  await fsp.writeFile(path.join(cacheB, 'data'), 'cache-b');
  await fsp.mkdir(path.join(aiRoot, 'empty-one'));
  await fsp.mkdir(path.join(aiRoot, 'empty-two'));
  await handlers['ui.scan.start']({ rootPath: aiRoot });
  assert.equal((await waitActualScan()).state, 'completed');
  await handlers['ui.guide.set']({ seen: true, version: 4 });
  await handlers['ui.prefs.set']({
    theme: 'dark', opticalTheme: 'ice', fastScan: true,
    aiProviderId: 'p1', aiModel: 'm1', aiNotesAuto: false, aiNotesExpanded: false,
    quickHidden: [], columnOrder: ['name', 'date', 'type', 'size']
  });

  for (const key of Object.keys(listeners)) delete listeners[key];
  for (const key of Object.keys(documentListeners)) delete documentListeners[key];
  for (const key of Object.keys(permissionListeners)) delete permissionListeners[key];
  timers.clear();
  prefs.clear();
  prefs.set('container-space-manager:prefs:v2', JSON.stringify({ guideSeen: true, guideVersion: 4 }));
  markup = '';
  permissionRootNode._markup = '';
  permissionMarkup = '';
  app.innerHTML = '';
  chatBodyMock.scrollTop = 0;
  chatBodyMock.scrollHeight = 1200;
  chatBodyMock.clientHeight = 400;
  chatBodyMock._messageRects.clear();
  chatJumpButton._visible = false;
  chatJumpButton.attrs = {};
  chatJumpButton.tabIndex = 0;

  let handleSeq = 0;
  const handles = new Map();
  const streamCalls = [];
  let scriptedRounds = [];
  const originalModel = windowMock.aicode.model;
  windowMock.aicode.model = {
    async listProviders() { return { providers: [{ id: 'p1', name: 'TestProvider' }] }; },
    async listModels() { return { models: [{ id: 'm1', name: 'TestModel' }] }; },
    async create(input) {
      const handle = `h-${++handleSeq}`;
      handles.set(handle, { systemPrompt: input.systemPrompt || '' });
      return { handle };
    },
    async stream(input) {
      const script = handles.get(input.handleId) || {};
      streamCalls.push({
        systemPrompt: script.systemPrompt,
        tools: (input.tools || []).map(tool => tool.name),
        messages: JSON.parse(JSON.stringify(input.messages || []))
      });
      const round = scriptedRounds.shift();
      return { status: 'success', final: round ? round.final : { content: '完成' } };
    },
    async close() { return {}; }
  };
  t.after(() => { windowMock.aicode.model = originalModel; });

  vm.runInContext(main, context, { filename: 'dist/pages/main.js' });
  await waitUntil(() => markup.includes('app-shell') && !markup.includes('guide-page'), 'chat test page did not open');
  async function waitForChatPermission(expectText) {
    await waitUntil(() => permissionMarkup.includes('data-action="chat-permission-allow"') && permissionMarkup.includes('data-action="chat-permission-deny"')
      && (!expectText || permissionMarkup.includes(expectText)), `chat permission popup missing: ${expectText}`);
  }
  async function waitForNoChatPermission() {
    await waitUntil(() => !permissionMarkup.includes('data-action="chat-permission-allow"'), 'chat permission popup did not close');
  }

  await click('nav-chat');
  await waitUntil(() => markup.includes('chat-page') && markup.includes('chat-mode-pill readonly'), 'chat page did not open in readonly mode');
  assert.match(markup, /data-action="chat-mode-toggle"[^>]*aria-pressed="false"/);
  assert.match(markup, /<span>只读<\/span>/);
  assert.equal(chatBodyMock.scrollTop, 800);
  assert.equal(chatJumpButton.attrs['aria-hidden'], 'true');
  assert.equal(chatJumpButton.classList.contains('visible'), false);

  // 只读模式：模型即使请求移入回收站工具也会被运行时拒绝，文件不变。
  scriptedRounds = [
    { final: { content: '', toolCalls: [
      { id: 'call-readonly', name: 'space_trash_paths', arguments: { paths: [victimFile] } },
      { id: 'call-readonly-clean', name: 'space_clean_cleanup', arguments: { mode: 'cache' } }
    ] } },
    { final: { content: '只读完成' } }
  ];
  nodes['chat-input'] = makeNode('chat-input', 'TEXTAREA');
  await typeInput('chat-input', '请清理这个文件');
  await click('chat-send');
  await waitUntil(() => markup.includes('只读完成') && streamCalls.length >= 2, 'readonly chat did not finish');
  assert.ok(streamCalls[0].tools.includes('space_list_directory'));
  assert.ok(streamCalls[0].tools.includes('space_browse_files'));
  assert.ok(streamCalls[0].tools.includes('space_storage_overview'));
  assert.ok(streamCalls[0].tools.includes('space_scan_status'));
  assert.ok(streamCalls[0].tools.includes('space_trash_list'));
  assert.ok(!streamCalls[0].tools.includes('space_trash_paths'));
  assert.ok(!streamCalls[0].tools.includes('space_clean_cleanup'));
  assert.ok(!streamCalls[0].tools.includes('propose_cleanup_plan'));
  assert.match(streamCalls[0].systemPrompt, /当前为只读模式/);
  assert.match(streamCalls[0].systemPrompt, /绝对禁止删除/);
  assert.doesNotMatch(streamCalls[0].systemPrompt, /主会话拍板/);
  const readonlyToolMessages = streamCalls[1].messages.filter(message => message.role === 'tool');
  assert.equal(readonlyToolMessages.length, 2);
  assert.ok(readonlyToolMessages.every(message => String(message.content).includes('只读模式已拒绝')));
  assert.equal(fs.existsSync(victimFile), true);
  assert.equal(fs.existsSync(path.join(victim, '.container-space-trash')), false);
  assert.equal(fs.existsSync(cacheA), true);
  assert.equal(fs.existsSync(cacheB), true);

  // 执行模式：可调用移入回收站工具，文件可恢复，不是永久删除。
  await click('chat-mode-toggle');
  await waitUntil(() => markup.includes('chat-mode-pill execute') && markup.includes('aria-pressed="true"'), 'execute mode did not toggle');
  assert.match(markup, /<span>执行<\/span>/);
  const beforeExecute = streamCalls.length;
  scriptedRounds = [
    { final: { content: '', toolCalls: [
      { id: 'call-exec', name: 'space_trash_paths', arguments: { paths: [victimFile] } },
      { id: 'call-create', name: 'space_create_entry', arguments: { parentPath: aiRoot, name: 'ai-created.txt', kind: 'file' } }
    ] } },
    { final: { content: '执行完成' } }
  ];
  nodes['chat-input'] = makeNode('chat-input', 'TEXTAREA');
  await typeInput('chat-input', '把它移入回收站');
  await click('chat-send');
  await waitForChatPermission(victimFile);
  assert.match(permissionMarkup, /chat-permission-card/);
  assert.match(permissionMarkup, /移入回收站授权/);
  assert.match(permissionMarkup, /只授权本次操作/);
  assert.equal(fs.existsSync(victimFile), true);
  assert.equal(fs.existsSync(path.join(aiRoot, 'ai-created.txt')), false);
  await click('chat-permission-allow');
  await waitForChatPermission('ai-created.txt');
  assert.match(permissionMarkup, /新建文本文件授权/);
  assert.equal(fs.existsSync(victimFile), false);
  assert.equal(fs.existsSync(path.join(aiRoot, 'ai-created.txt')), false);
  await click('chat-permission-allow');
  await waitUntil(() => markup.includes('执行完成') && streamCalls.length >= beforeExecute + 2, 'execute chat did not finish');
  assert.ok(streamCalls[beforeExecute].tools.includes('space_trash_paths'));
  assert.ok(streamCalls[beforeExecute].tools.includes('space_create_entry'));
  assert.ok(streamCalls[beforeExecute].tools.includes('space_rename_entry'));
  assert.ok(streamCalls[beforeExecute].tools.includes('space_move_entry'));
  assert.ok(streamCalls[beforeExecute].tools.includes('space_restore_trash'));
  assert.ok(streamCalls[beforeExecute].tools.includes('space_clean_cleanup'));
  assert.match(streamCalls[beforeExecute].systemPrompt, /当前为执行模式/);
  assert.match(streamCalls[beforeExecute].systemPrompt, /分页获取/);
  assert.match(streamCalls[beforeExecute].systemPrompt, /弹窗请用户授权/);
  assert.doesNotMatch(streamCalls[beforeExecute].systemPrompt, /propose_cleanup_plan/);
  assert.ok(streamCalls[beforeExecute + 1].messages.some(message => message.role === 'tool' && String(message.content).includes(victimFile) && String(message.content).includes('"count":1')));
  assert.equal(fs.existsSync(victimFile), false);
  assert.equal(fs.existsSync(path.join(aiRoot, 'ai-created.txt')), true);
  const victimTrash = path.join(victim, '.container-space-trash');
  assert.equal(fs.existsSync(victimTrash), true);
  const victimTrashItems = fs.readdirSync(victimTrash).filter(name => name.endsWith('.item'));
  assert.equal(victimTrashItems.length, 1);
  assert.equal(fs.readFileSync(path.join(victimTrash, victimTrashItems[0]), 'utf8'), 'bye');
  assert.ok((await handlers['ui.trash.list']({})).items.some(item => item.name === 'file.txt'));

  // 右侧用户消息定位点与回到最新消息按钮。
  assert.equal((markup.match(/data-action="chat-user-marker"/g) || []).length, 2);
  assert.match(markup, /data-message-index="0"[^>]*aria-label="定位到第 1 条用户消息/);
  assert.match(markup, /data-message-index="2"[^>]*aria-label="定位到第 2 条用户消息/);
  chatBodyMock.scrollHeight = 1500;
  chatBodyMock.clientHeight = 500;
  chatBodyMock.scrollTop = 1000;
  chatBodyMock._messageRects.set('0', { top: -610 });
  await click('chat-user-marker', { messageIndex: '0' });
  assert.equal(chatBodyMock.scrollTop, 340);
  assert.equal(chatJumpButton.classList.contains('visible'), true);
  assert.equal(chatJumpButton.attrs['aria-hidden'], 'false');
  await click('chat-jump-bottom');
  assert.equal(chatBodyMock.scrollTop, 1000);
  assert.equal(chatJumpButton.classList.contains('visible'), false);
  assert.equal(chatJumpButton.attrs['aria-hidden'], 'true');
  chatBodyMock.scrollTop = 120;
  await emit('scroll', chatBodyMock);
  assert.equal(chatJumpButton.classList.contains('visible'), true);
  assert.equal(chatJumpButton.attrs['aria-hidden'], 'false');
  await click('chat-mode-toggle');
  assert.equal(chatBodyMock.scrollTop, 120);
  assert.equal(chatJumpButton.attrs['aria-hidden'], 'false');
  await click('chat-mode-toggle');
  assert.equal(chatBodyMock.scrollTop, 120);

  // 页面内授权弹窗拒绝后不执行修改。
  scriptedRounds = [
    { final: { content: '', toolCalls: [
      { id: 'call-deny', name: 'space_create_entry', arguments: { parentPath: aiRoot, name: 'deny-me.txt', kind: 'file' } }
    ] } },
    { final: { content: '已拒绝创建' } }
  ];
  nodes['chat-input'] = makeNode('chat-input', 'TEXTAREA');
  await typeInput('chat-input', '创建一个测试文件');
  await click('chat-send');
  await waitForChatPermission('deny-me.txt');
  assert.match(permissionMarkup, /新建文本文件授权/);
  await click('chat-permission-deny');
  await waitUntil(() => markup.includes('已拒绝创建'), 'denied execute chat did not finish');
  assert.equal(fs.existsSync(path.join(aiRoot, 'deny-me.txt')), false);
  const deniedToolMessages = streamCalls[streamCalls.length - 1].messages.filter(message => message.role === 'tool');
  assert.ok(deniedToolMessages.some(message => String(message.content).includes('用户已拒绝授权')));

  // 点击弹窗遮罩或按返回键可取消授权，不执行修改，也不卡住对话。
  scriptedRounds = [
    { final: { content: '', toolCalls: [{ id: 'call-mask', name: 'space_create_entry', arguments: { parentPath: aiRoot, name: 'mask-close.txt', kind: 'file' } }] } },
    { final: { content: '遮罩已取消' } }
  ];
  nodes['chat-input'] = makeNode('chat-input', 'TEXTAREA');
  await typeInput('chat-input', '点击遮罩取消授权');
  await click('chat-send');
  await waitForChatPermission('mask-close.txt');
  for (const callback of permissionListeners.click || []) {
    await callback({ target: { classList: { contains: name => name === 'chat-permission-mask' }, closest: () => null, disabled: false } });
  }
  await flush();
  await waitForNoChatPermission();
  await waitUntil(() => markup.includes('遮罩已取消'), 'mask-cancelled permission did not finish');
  assert.equal(fs.existsSync(path.join(aiRoot, 'mask-close.txt')), false);

  scriptedRounds = [
    { final: { content: '', toolCalls: [{ id: 'call-back', name: 'space_create_entry', arguments: { parentPath: aiRoot, name: 'back-close.txt', kind: 'file' } }] } },
    { final: { content: '返回键已取消' } }
  ];
  nodes['chat-input'] = makeNode('chat-input', 'TEXTAREA');
  await typeInput('chat-input', '按返回键取消授权');
  await click('chat-send');
  await waitForChatPermission('back-close.txt');
  assert.equal(back(), true);
  await flush();
  await waitForNoChatPermission();
  await waitUntil(() => markup.includes('返回键已取消'), 'back-cancelled permission did not finish');
  assert.equal(fs.existsSync(path.join(aiRoot, 'back-close.txt')), false);

  // 缓存清理页的“AI 分析全部”从执行模式发起也只读，并发送全部候选目录。
  await click('nav-home');
  await waitUntil(() => homeHtml().includes('data-tool="cache"'), 'home did not load before AI analysis');
  await click('quick-tool', { tool: 'cache' });
  await waitUntil(() => lastCall('ui.scan.files')?.args.mode === 'cache' && resultsHtml().includes('.cache'), 'cache cleanup list did not load');
  const beforeAnalysis = streamCalls.length;
  scriptedRounds = [
    { final: { content: '', toolCalls: [
      { id: 'call-browse-cache', name: 'space_browse_files', arguments: { mode: 'cache', limit: 20 } },
      { id: 'call-overview', name: 'space_storage_overview', arguments: {} }
    ] } },
    { final: { content: '缓存分析完成' } }
  ];
  await click('cleanup-ai-analyze', { scope: 'cache' });
  await waitUntil(() => markup.includes('缓存分析完成') && streamCalls.length >= beforeAnalysis + 2, 'AI analysis did not finish');
  const analysis = streamCalls[beforeAnalysis];
  assert.ok(!analysis.tools.includes('space_trash_paths'));
  assert.ok(analysis.tools.includes('space_browse_files'));
  assert.ok(analysis.tools.includes('space_storage_overview'));
  assert.match(analysis.systemPrompt, /当前为只读模式/);
  const analysisUser = analysis.messages.find(message => message.role === 'user');
  assert.ok(analysisUser);
  assert.match(analysisUser.content, /缓存清理 AI 分析/);
  assert.match(analysisUser.content, /space_browse_files/);
  assert.match(analysisUser.content, /按 offset\/limit 分页/);
  assert.match(analysisUser.content, /只做分析，不要移入回收站、清理或删除任何文件/);
  assert.ok(!analysisUser.content.includes(cacheA));
  assert.ok(!analysisUser.content.includes(cacheB));
  const analysisToolMessages = streamCalls[beforeAnalysis + 1].messages.filter(message => message.role === 'tool');
  const browseMessage = analysisToolMessages.find(message => String(message.content).includes('"mode":"cache"'));
  assert.ok(browseMessage);
  const browseOutput = JSON.parse(browseMessage.content);
  assert.equal(browseOutput.total, 2);
  assert.deepEqual(browseOutput.items.map(item => item.path).sort(), [cacheA, cacheB].sort());
  assert.equal(browseOutput.cleanup.count, 2);
  assert.ok(browseOutput.cleanup.bytes > 0);
  const overviewMessage = analysisToolMessages.find(message => String(message.content).includes('"scope":"root"'));
  assert.ok(overviewMessage);
  const overviewOutput = JSON.parse(overviewMessage.content);
  assert.equal(overviewOutput.loaded, true);
  assert.equal(typeof overviewOutput.counts.files, 'number');
  assert.match(markup, /缓存清理分析/);
  assert.match(markup, /chat-mode-pill readonly/);
  assert.match(markup, /<span>只读<\/span>/);
  assert.equal(chatBodyMock.scrollTop, 1000);
  assert.equal(fs.existsSync(cacheA), true);
  assert.equal(fs.existsSync(cacheB), true);

  // 页面内授权弹窗不依赖宿主 permissions 桥（宿主提供时也不会调用），确认后批量移入回收站，仍不是永久删除。
  const originalHostPermissions = windowMock.aicode.permissions;
  const hostPermissionCalls = [];
  windowMock.aicode.permissions = {
    async request(options) { hostPermissionCalls.push(options); throw new Error('host permission card unavailable'); },
    async cancel() { return { cancelled: true }; }
  };
  try {
    await click('chat-mode-toggle');
    await waitUntil(() => markup.includes('chat-mode-pill execute'), 'execute mode did not re-enable after analysis');
    scriptedRounds = [
      { final: { content: '', toolCalls: [{ id: 'call-clean-all', name: 'space_clean_cleanup', arguments: { mode: 'cache' } }] } },
      { final: { content: '批量清理完成' } }
    ];
    nodes['chat-input'] = makeNode('chat-input', 'TEXTAREA');
    await typeInput('chat-input', '把缓存移入回收站');
    await click('chat-send');
    await waitForChatPermission('缓存目录');
    assert.match(permissionMarkup, /批量清理授权/);
    assert.match(permissionMarkup, /只授权本次操作/);
    assert.equal(hostPermissionCalls.length, 0);
    await click('chat-permission-allow');
    await waitForNoChatPermission();
    await waitUntil(() => markup.includes('批量清理完成'), 'bulk cleanup tool did not finish');
    assert.equal(hostPermissionCalls.length, 0);
    assert.match(markup, /批量清理完成/);
  } finally {
    if (originalHostPermissions === undefined) delete windowMock.aicode.permissions;
    else windowMock.aicode.permissions = originalHostPermissions;
  }
  assert.equal(fs.existsSync(cacheA), false);
  assert.equal(fs.existsSync(cacheB), false);
  assert.equal(fs.existsSync(path.join(aiRoot, 'work', '.container-space-trash')), true);
  assert.equal(fs.existsSync(path.join(aiRoot, 'project', '.container-space-trash')), true);
  const finalTrash = await handlers['ui.trash.list']({});
  assert.ok(finalTrash.items.some(item => item.name === '.cache'));
  assert.ok(finalTrash.items.some(item => item.name === 'cache'));

  // 只读模式删除：先检索确认详情与作用，确认卡片 → 弹窗授权 → 自动进入执行模式移入回收站。
  await click('chat-clear');
  await waitUntil(() => markup.includes('chat-empty') && markup.includes('chat-mode-pill readonly'), 'new readonly chat session did not open');
  const beforePropose = streamCalls.length;
  scriptedRounds = [
    { final: { content: '', toolCalls: [
      { id: 'call-propose-cancel', name: 'space_propose_delete', arguments: { paths: [proposeFile], details: [{ path: proposeFile, purpose: '测试删除确认的文本文件' }] } }
    ] } },
    { final: { content: '已取消删除' } }
  ];
  nodes['chat-input'] = makeNode('chat-input', 'TEXTAREA');
  await typeInput('chat-input', '删除 propose-me.txt');
  await click('chat-send');
  await waitUntil(() => markup.includes('chat-delete-card') && markup.includes('propose-me.txt'), 'delete confirm card did not appear');
  assert.match(markup, /确认删除 1 项/);
  assert.match(markup, /propose-me.txt/);
  assert.match(markup, /测试删除确认的文本文件/);
  assert.match(markup, /chat-mode-pill readonly/);
  assert.equal(fs.existsSync(proposeFile), true);
  assert.equal(permissionMarkup.includes('chat-permission-allow'), false);
  assert.ok(streamCalls[beforePropose].tools.includes('space_propose_delete'));
  assert.ok(!streamCalls[beforePropose].tools.includes('space_trash_paths'));
  assert.match(streamCalls[beforePropose].systemPrompt, /space_propose_delete/);
  await click('chat-delete-cancel');
  await waitUntil(() => markup.includes('已取消删除') && !markup.includes('chat-delete-card'), 'cancelled delete did not finish');
  assert.equal(fs.existsSync(proposeFile), true);
  assert.match(markup, /chat-mode-pill readonly/);
  assert.equal(permissionMarkup.includes('chat-permission-allow'), false);
  const cancelRound = streamCalls[beforePropose + 1].messages.filter(message => message.role === 'tool');
  assert.ok(cancelRound.some(message => String(message.content).includes('"confirmed":false') && String(message.content).includes('未进入执行模式')));

  scriptedRounds = [
    { final: { content: '', toolCalls: [
      { id: 'call-propose-ok', name: 'space_propose_delete', arguments: { paths: [proposeFile], details: [{ path: proposeFile, purpose: '测试删除确认的文本文件' }] } }
    ] } },
    { final: { content: '已移入回收站' } }
  ];
  nodes['chat-input'] = makeNode('chat-input', 'TEXTAREA');
  await typeInput('chat-input', '确认删除 propose-me.txt');
  await click('chat-send');
  await waitUntil(() => markup.includes('chat-delete-card') && markup.includes('确认删除 1 项'), 'delete confirm card did not appear again');
  await click('chat-delete-confirm');
  await waitForChatPermission(proposeFile);
  assert.match(permissionMarkup, /进入执行模式并移入回收站授权/);
  assert.match(permissionMarkup, /&quot;toMode&quot;: &quot;execute&quot;/);
  assert.match(markup, /chat-mode-pill readonly/);
  assert.equal(fs.existsSync(proposeFile), true);
  await click('chat-permission-allow');
  await waitUntil(() => markup.includes('已移入回收站') && markup.includes('chat-mode-pill execute'), 'confirmed delete did not enter execute mode');
  await waitForNoChatPermission();
  assert.equal(fs.existsSync(proposeFile), false);
  assert.equal(fs.existsSync(path.join(aiRoot, '.container-space-trash')), true);
  assert.ok((await handlers['ui.trash.list']({})).items.some(item => item.name === 'propose-me.txt'));
  const proposeOkRound = streamCalls[streamCalls.length - 1].messages.filter(message => message.role === 'tool');
  assert.ok(proposeOkRound.some(message => /"confirmed":true/.test(String(message.content)) && /"mode":"execute"/.test(String(message.content))));

  // 检查点与撤销：消息带检查点；支持仅恢复文件、仅恢复对话、恢复文件与对话。
  await waitUntil(async () => {
    const saved = await handlers['ui.chat.load']({});
    return saved.sessions.some(session => (session.messages || []).some(message => Array.isArray(message.checkpoint?.ops) && message.checkpoint.ops.length === 1));
  }, 'checkpoint ops were not persisted to plugin backend');
  assert.match(markup, /data-action="chat-checkpoint-menu"/);
  assert.match(markup, /chat-checkpoint-count/);
  await click('chat-checkpoint-menu', { messageIndex: '2' });
  await waitUntil(() => markup.includes('chat-checkpoint-menu') && markup.includes('恢复文件与对话') && markup.includes('仅恢复对话') && markup.includes('仅恢复文件'), 'checkpoint menu did not open');
  await click('chat-checkpoint-apply', { messageIndex: '2', checkpointAction: 'restore-files' });
  await waitUntil(() => fs.existsSync(proposeFile) && fs.readFileSync(proposeFile, 'utf8') === 'propose' && markup.includes('chat-checkpoint-reverted'), 'restore-files did not restore the trashed file');
  assert.match(markup, /chat-checkpoint-reverted/);
  assert.ok(!(await handlers['ui.trash.list']({})).items.some(item => item.name === 'propose-me.txt'));
  assert.match(markup, /已移入回收站/);
  assert.match(markup, /chat-mode-pill execute/);

  // 仅恢复对话：删除消息与上下文，保留文件现状（新建文件不撤销）。
  const keepFile = path.join(aiRoot, 'keep-file.txt');
  scriptedRounds = [
    { final: { content: '', toolCalls: [{ id: 'call-keep', name: 'space_create_entry', arguments: { parentPath: aiRoot, name: 'keep-file.txt', kind: 'file' } }] } },
    { final: { content: '创建完成保留' } }
  ];
  nodes['chat-input'] = makeNode('chat-input', 'TEXTAREA');
  await typeInput('chat-input', '先创建一个保留文件再只恢复对话');
  await click('chat-send');
  await waitForChatPermission('keep-file.txt');
  await click('chat-permission-allow');
  await waitUntil(() => markup.includes('创建完成保留') && fs.existsSync(keepFile), 'keep file chat did not finish');
  assert.match(markup, /data-action="chat-checkpoint-menu" data-message-index="4"/);
  await click('chat-checkpoint-menu', { messageIndex: '4' });
  await click('chat-checkpoint-apply', { messageIndex: '4', checkpointAction: 'restore-chat' });
  await waitUntil(() => !markup.includes('创建完成保留') && fs.existsSync(keepFile), 'restore-chat did not remove messages or touched the file');
  assert.ok(markup.includes('先创建一个保留文件再只恢复对话'));
  assert.match(markup, /<textarea id="chat-input"[^>]*>先创建一个保留文件再只恢复对话<\/textarea>/);
  assert.equal(fs.existsSync(keepFile), true);

  // 恢复文件与对话：撤销文件、删除此消息及之后消息、原提问填回输入框。
  const undoAllFile = path.join(aiRoot, 'undo-all.txt');
  scriptedRounds = [
    { final: { content: '', toolCalls: [{ id: 'call-undo-all', name: 'space_create_entry', arguments: { parentPath: aiRoot, name: 'undo-all.txt', kind: 'file' } }] } },
    { final: { content: '创建完成待撤销' } }
  ];
  nodes['chat-input'] = makeNode('chat-input', 'TEXTAREA');
  await typeInput('chat-input', '再创建一个然后全部撤销');
  await click('chat-send');
  await waitForChatPermission('undo-all.txt');
  await click('chat-permission-allow');
  await waitUntil(() => markup.includes('创建完成待撤销') && fs.existsSync(undoAllFile), 'undo-all file chat did not finish');
  await click('chat-checkpoint-menu', { messageIndex: '4' });
  await click('chat-checkpoint-apply', { messageIndex: '4', checkpointAction: 'restore-all' });
  await waitUntil(() => !fs.existsSync(undoAllFile) && !markup.includes('创建完成待撤销'), 'restore-all did not revert file and chat');
  assert.ok(markup.includes('再创建一个然后全部撤销'));
  assert.match(markup, /<textarea id="chat-input"[^>]*>再创建一个然后全部撤销<\/textarea>/);
  assert.ok((await handlers['ui.trash.list']({})).items.some(item => item.name === 'undo-all.txt'));
  assert.match(markup, /确认删除 propose-me.txt/);
  assert.equal((markup.match(/data-action="chat-checkpoint-menu"/g) || []).length, 2);

  scriptedRounds = [{ final: { content: '继续总结完成' } }];
  nodes['chat-input'] = makeNode('chat-input', 'TEXTAREA');
  await typeInput('chat-input', '继续总结');
  await click('chat-send');
  await waitUntil(() => markup.includes('继续总结完成'), 'post-restore chat did not finish');
  const postRestoreHistory = streamCalls[streamCalls.length - 1].messages;
  assert.ok(postRestoreHistory.some(message => message.role === 'user' && String(message.content).includes('确认删除 propose-me.txt')));
  assert.ok(!postRestoreHistory.some(message => message.role === 'user' && String(message.content).includes('再创建一个然后全部撤销')));

  // 切回缓存清理分析会话，确认重载后仍恢复该会话与历史。
  const beforeReload = await handlers['ui.chat.load']({});
  const analysisSession = beforeReload.sessions.find(session => (session.messages || []).some(message => message.content === '批量清理完成'));
  assert.ok(analysisSession);
  await click('chat-history-toggle');
  await waitUntil(() => markup.includes('chat-sessions'), 'history panel did not open before reload');
  await click('chat-session', { sessionId: analysisSession.id });
  await waitUntil(() => markup.includes('缓存清理分析') && markup.includes('chat-mode-pill execute'), 'did not switch back to analysis session before reload');

  // 插件重载：清空页面 localStorage 后，对话记录仍从插件后端文件恢复。
  await waitUntil(async () => {
    const saved = await handlers['ui.chat.load']({});
    return saved.currentId === analysisSession.id && saved.sessions.some(session => (session.messages || []).some(message => message.content === '批量清理完成'));
  }, 'chat history did not persist to plugin backend');
  const persisted = await handlers['ui.chat.load']({});
  assert.ok(persisted.sessions.length >= 2);
  assert.ok(persisted.sessions.some(session =>
    (session.messages || []).some(message => message.content === '请清理这个文件') &&
    (session.messages || []).some(message => message.content === '只读完成') &&
    (session.messages || []).some(message => message.content === '执行完成')
  ));
  const persistedCurrent = persisted.currentId;
  const persistedSessionCount = persisted.sessions.length;
  for (const key of Object.keys(listeners)) delete listeners[key];
  for (const key of Object.keys(documentListeners)) delete documentListeners[key];
  for (const key of Object.keys(permissionListeners)) delete permissionListeners[key];
  timers.clear();
  prefs.clear();
  markup = '';
  permissionRootNode._markup = '';
  permissionMarkup = '';
  app.innerHTML = '';
  chatBodyMock.scrollTop = 0;
  chatBodyMock.scrollHeight = 1200;
  chatBodyMock.clientHeight = 400;
  chatBodyMock._messageRects.clear();
  chatJumpButton._visible = false;
  chatJumpButton.attrs = {};
  chatJumpButton.tabIndex = 0;
  vm.runInContext(main, context, { filename: 'dist/pages/main.js' });
  await waitUntil(() => markup.includes('app-shell') && !markup.includes('guide-page'), 'page did not reopen after reload');
  await click('nav-chat');
  await waitUntil(() => markup.includes('chat-page') && markup.includes('批量清理完成'), 'saved chat history not restored after reload');
  assert.match(markup, /缓存清理分析/);
  assert.match(markup, /缓存分析完成/);
  assert.match(markup, /把缓存移入回收站/);
  assert.match(markup, /chat-mode-pill execute/);
  assert.equal(chatBodyMock.scrollTop, 800);
  const restored = await handlers['ui.chat.load']({});
  assert.equal(restored.currentId, persistedCurrent);
  assert.equal(restored.sessions.length, persistedSessionCount);
  const originalRestored = restored.sessions.find(session => (session.messages || []).some(message => message.content === '请清理这个文件'));
  assert.ok(originalRestored);
  assert.ok((originalRestored.messages || []).some(message => message.content === '只读完成'));
  assert.ok((originalRestored.messages || []).some(message => message.content === '执行完成'));
  assert.ok(!prefs.has('container-space-manager:chat:v1'));

  // 右滑手势只拦截非横向滚动区域的右滑，不拦截纵向滚动与可回滚的横向列表。
  const fireTouch = (type, touches, target = { classList: { contains: () => false } }) => {
    let prevented = false;
    let stopped = false;
    for (const callback of documentListeners[type] || []) {
      callback({ touches, target, cancelable: true, preventDefault() { prevented = true; }, stopPropagation() { stopped = true; } });
    }
    return { prevented, stopped };
  };
  fireTouch('touchstart', [{ clientX: 200, clientY: 200 }]);
  const rightSwipe = fireTouch('touchmove', [{ clientX: 262, clientY: 202 }]);
  assert.equal(rightSwipe.prevented, true);
  fireTouch('touchend', []);
  fireTouch('touchstart', [{ clientX: 200, clientY: 200 }]);
  const verticalScroll = fireTouch('touchmove', [{ clientX: 206, clientY: 262 }]);
  assert.equal(verticalScroll.prevented, false);
  fireTouch('touchend', []);
  const scroller = { nodeType: 1, classList: { contains: name => name === 'file-table-scroll' }, scrollWidth: 600, clientWidth: 320, scrollLeft: 40, parentElement: null };
  fireTouch('touchstart', [{ clientX: 200, clientY: 200 }], scroller);
  const scrollerSwipe = fireTouch('touchmove', [{ clientX: 262, clientY: 202 }], scroller);
  assert.equal(scrollerSwipe.prevented, false);
  fireTouch('touchend', []);
  const scrollerStart = { ...scroller, scrollLeft: 0 };
  fireTouch('touchstart', [{ clientX: 200, clientY: 200 }], scrollerStart);
  const scrollerBlocked = fireTouch('touchmove', [{ clientX: 262, clientY: 202 }], scrollerStart);
  assert.equal(scrollerBlocked.prevented, true);
  fireTouch('touchend', []);
});
