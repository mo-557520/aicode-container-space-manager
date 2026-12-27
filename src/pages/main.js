(() => {
  'use strict';

  const app = document.getElementById('app');
  const opticalStage = document.getElementById('optical-stage');
  const APP_VERSION = '1.0.0';
  const PAGE_SIZE = 50;
  const PREF_KEY = 'container-space-manager:prefs:v2';
  const CHAT_STORAGE_KEY = 'container-space-manager:chat:v1';
  const GUIDE_VERSION = 4;
  const GUIDE_STEPS = [
    {
      kicker: '欢迎', icon: 'storage', title: '欢迎使用容器空间管理',
      summary: '这是一个面向 AiCode 容器文件系统的空间查看与清理工具：先建立索引，再按类型、大小和位置查看文件；清理项目会先移入回收站，可恢复。',
      points: [
        '只读取容器内文件元数据与内容，不扫描 AiCode 工作区（含外部工作区）和手机共享存储',
        '默认深色模式与冰川主题；浅色模式不加载动态极光背景',
        '空目录、缓存清理和 AI 执行模式都只把项目移入回收站，永久删除需在回收站单独确认'
      ],
      tip: '接下来用 13 步了解全部功能，随时可点“跳过引导”，之后也能从设置重新打开。'
    },
    {
      kicker: '使用边界', icon: 'info', title: '只扫描容器，不读取工作区',
      summary: '插件运行在独立容器中，AiCode 工作区（含通过“添加外部工作区”加入的目录）不会挂载进插件容器，因此无法在这里扫描或读取。',
      points: [
        '可扫描：容器内可访问目录，例如 /、/root、/tmp',
        '不扫描：AiCode 工作区、手机共享存储、/proc、/sys、/dev 等虚拟目录',
        '需要清理工作区文件时，可先在聊天中让 AI 复制到 /root 或 /tmp 后再扫描'
      ],
      tip: '设置中的扫描页和关于页也会持续显示这一说明。'
    },
    {
      kicker: '开始扫描', icon: 'refresh', title: '快速扫描与完整扫描',
      summary: '首次使用需要手动建立一次文件索引，两种扫描都只读取元数据，不改动文件内容。',
      points: [
        '快速扫描（推荐）：先快速查看占用和文件列表；node_modules、.git、.gradle 及缓存/构建目录只保留目录节点',
        '完整扫描：连同依赖、缓存、构建目录内部一起扫描，适合彻底查找大文件',
        '快速扫描完成后可随时点“继续完整扫描”补全，不会从头重扫',
        '扫描过程中可随时取消，取消后只保留已索引结果'
      ],
      tip: '不确定时先选快速扫描，之后需要再补全即可。'
    },
    {
      kicker: '主页', icon: 'home', title: '主页总览',
      summary: '主页展示容器内已索引文件的总大小、块占用估算、目录数量和分类占比条。',
      points: [
        '“存储分析”按钮可进入空间分布图与统计卡片',
        '“最近文件”列出最近修改的文件，点开即可查看详情',
        '顶部按钮可重新扫描、全局搜索、让 AI 重写当前页说明、切换深浅色'
      ],
      tip: '默认使用深色模式与冰川主题，可在“设置 → 外观”中切换浅色或玫瑰、鸢尾、琥珀主题。'
    },
    {
      kicker: '快捷分类', icon: 'shapes', title: '按类型快速定位',
      summary: '图片、视频、音频、文档、压缩包、安装包和回收站按类型聚合，点卡片进入对应列表。',
      chips: [
        { icon: 'image', label: '图片' }, { icon: 'video', label: '视频' }, { icon: 'audio', label: '音频' },
        { icon: 'doc', label: '文档' }, { icon: 'zip', label: '压缩包' }, { icon: 'package', label: '安装包' },
        { icon: 'trash', label: '回收站' }
      ],
      points: [
        '点“自定义”可以隐藏或恢复主页快捷分类卡片',
        '分类列表可再按扩展名筛选，全部在扫描范围内查找',
        '分类只代表识别范围，能否预览取决于设备是否支持对应格式'
      ],
      tip: '回收站卡片会保留你移入回收站的项目，可恢复或确认永久删除。'
    },
    {
      kicker: '快捷工具', icon: 'tool', title: '清理入口与 AI 分析',
      summary: '主页快捷工具提供空目录清理、大文件和缓存清理入口；清理项目会先移入回收站，不会立刻永久删除。',
      points: [
        '空目录清理：列出可清理的空目录，一键移入各自目录旁的隐藏回收站',
        '大文件：按大小排序找出占用最高的文件',
        '缓存清理：识别 .cache、cache(s)、.npm、.pub-cache、__pycache__ 等缓存目录，同样移入回收站',
        '清理栏提供“AI 分析全部”，会把当前检索到的全部目录发到 AI 对话分析风险与清理建议',
        '到回收站可恢复项目，或确认后永久删除'
      ],
      tip: '移入回收站不会立即释放空间；只有到回收站永久删除后才会释放空间，且不可恢复。'
    },
    {
      kicker: '浏览文件', icon: 'folder', title: '浏览、定位与筛选',
      summary: '浏览页按目录展示文件表格；左上角“文件”标题可打开选择位置，只包含容器内位置。',
      points: [
        '点目录进入，顶部面包屑或返回键回到上级',
        '点表头排序；拖动列边缘调整列宽；可在设置 → 文件列表中调整分栏顺序',
        '顶部刷新按钮只检查当前目录增删，不会重扫整个容器',
        '搜索支持按文件名、扩展名或路径片段查找'
      ],
      tip: '切换位置只切换目录，不会触发重新扫描。'
    },
    {
      kicker: '文件操作', icon: 'doc', title: '查看、整理与多选',
      summary: '点击文件进入详情页；长按文件或文件夹（桌面端可右键）打开操作菜单。',
      points: [
        '支持新建文件夹/文本文件、重命名、移动（带目录选择器）、复制、剪切与粘贴',
        '长按菜单可进入多选，批量复制、剪切、移动或移入回收站',
        '系统目录、插件目录等受保护范围不可修改',
        '回收站与文件浏览使用同一表格，可按列排序，长按或点“更多”多选后批量恢复或永久删除；永久删除不可恢复'
      ],
      tip: 'AI 说明会显示在文件名下方，可在设置里关闭展开显示。'
    },
    {
      kicker: '内容查看', icon: 'image', title: '图片、文档、压缩包与更多',
      summary: '普通文件打开详情后可直接查看内容，能否解码取决于设备 WebView 与格式。',
      points: [
        '图片/视频/音频：内置查看器，较大视频可分段读取播放',
        'PDF：内置 PDF.js 分页阅读、缩放与文字提取',
        '文档：DOCX/XLSX/PPTX/ODT/ODS/ODP/EPUB/RTF 等基础文字提取',
        '压缩包与 APK：只读目录与条目预览；其他文件可切十六进制',
        '不同内容有大小上限，超出时会提示并可尝试十六进制分页'
      ],
      tip: '压缩包只读，不会解压回写或修改原文件。'
    },
    {
      kicker: 'AI 说明', icon: 'aiNotes', title: '为文件生成用途说明',
      summary: '使用已配置的供应商和模型，为文件或文件夹生成简短说明并保存在容器内说明文件里。',
      points: [
        '设置 → AI 分析与说明里可开启“AI 自动补充说明”，文件列表里可开启“展开显示 AI 说明”',
        '顶部 AI 按钮会先刷新当前列表，再重新生成当前页全部条目说明并覆盖旧说明',
        '生成过程中可随时停止；设置页“刷新说明”可重新读取已保存记录',
        '说明按路径保存，删除或修改文件后以实际文件为准'
      ],
      tip: 'AI 只看元数据和受限文本预览，不会执行删除或修改文件；需要先在设置里配置可用模型。'
    },
    {
      kicker: 'AI 对话', icon: 'chat', title: '只读与执行两种模式',
      summary: 'AI 对话页左下角可切换“只读”和“执行”两种模式，默认只读，用于分析占用、清理风险并给出建议。',
      points: [
        '只读模式：AI 只能查看目录、搜索文件、读取受限文本，不能直接删除或修改文件',
        '只读模式下让 AI 删除文件时，AI 会先检索并列出文件详情与作用，再由你确认；确认后弹窗授权并进入执行模式移入回收站',
        '执行模式：AI 请求移入回收站、新建、重命名、移动或恢复时，会像 AiCode 的 BUILD 模式一样弹窗请你授权',
        '每条你发送的消息都带检查点与撤销：可恢复文件与对话、仅恢复对话或仅恢复文件；文件恢复只会把新建项移入回收站',
        '拒绝授权则不会执行任何修改；执行模式也只移入隐藏回收站，仍可恢复，不会执行永久删除',
        '在空目录或缓存清理页点“AI 分析全部”，会把当前检索到的全部目录发到新对话分析',
        '对话、检查点与撤销记录保存在本地，可切换历史会话或新建对话'
      ],
      tip: '不确定时保持只读模式；执行模式也只移入回收站，永久删除仍需你在回收站确认。'
    },
    {
      kicker: '设置', icon: 'settings', title: '按习惯调整界面与行为',
      summary: '设置按外观、扫描、文件列表、AI 分析与说明、帮助与关于分类，点进对应分类即可调整。',
      points: [
        '浅色模式开关；默认深色模式与冰川主题',
        '浅色模式下不加载动态极光背景，深色模式下显示极光与星空背景',
        '快速扫描开关、分栏顺序、快捷分类自定义、AI 说明生成与显示开关',
        '底部的“新手引导”可随时重新打开本教程'
      ],
      tip: '列宽可直接在浏览页表头拖动调整，并会按设备记住。'
    },
    {
      kicker: '安全与帮助', icon: 'info', title: '安全边界与常见问题',
      summary: '插件只操作当前扫描范围内的文件，所有修改类操作都会重新校验路径、类型与扫描结果。',
      points: [
        '扫描进行中或取消后仅可浏览元数据，完成扫描后才能打开和管理文件',
        '不跟随符号链接、不跨挂载点，系统与插件目录受保护',
        '空目录、缓存清理和 AI 执行模式都只把项目移入回收站；永久删除需在回收站确认',
        'AI 说明、AI 分析会把必要的元数据或受限文本预览发送给你配置的模型供应商',
        'AiCode 工作区和手机共享存储无法在插件内读取，请先复制到容器内目录再处理'
      ],
      tip: '准备好后点击“开始使用”；之后可随时在设置或关于页重新打开新手引导。'
    }
  ];

  const CATEGORY_LABELS = {
    image: '图片', video: '视频', audio: '音频', document: '文档', config: '配置', source: '源代码',
    archive: '压缩包', package: '安装包', database: '数据库',
    logs: '日志', cache: '缓存', dependency: '依赖目录', build: '构建目录', repository: '版本数据',
    folder: '目录', link: '符号链接', other: '其他'
  };

  const QUICK_CATEGORIES = [
    { key: 'image', label: '图片', tint: 'purple', icon: 'image' },
    { key: 'video', label: '视频', tint: 'pink', icon: 'video' },
    { key: 'audio', label: '音频', tint: 'yellow', icon: 'audio' },
    { key: 'document', label: '文档', tint: 'blue', icon: 'doc' },
    { key: 'archive', label: '压缩包', tint: 'cyan', icon: 'zip' },
    { key: 'package', label: '安装包', tint: 'orange', icon: 'package' }
  ];

  const HOME_SHORTCUTS = [...QUICK_CATEGORIES, { key: 'trash', label: '回收站', icon: 'trash', tint: 'green' }];

  const MIME_BY_EXTENSION = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
    '.gif': 'image/gif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
    '.heic': 'image/heic', '.heif': 'image/heif', '.avif': 'image/avif',
    '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo', '.flv': 'video/x-flv', '.wmv': 'video/x-ms-wmv',
    '.3gp': 'video/3gpp', '.mpg': 'video/mpeg', '.mpeg': 'video/mpeg',
    '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.flac': 'audio/flac', '.m4a': 'audio/mp4',
    '.ogg': 'audio/ogg', '.aac': 'audio/aac', '.opus': 'audio/ogg', '.wma': 'audio/x-ms-wma',
    '.amr': 'audio/amr', '.mid': 'audio/midi', '.midi': 'audio/midi',
    '.apng': 'image/apng', '.jpe': 'image/jpeg', '.jfif': 'image/jpeg', '.pjp': 'image/jpeg', '.pjpeg': 'image/jpeg',
    '.tif': 'image/tiff', '.tiff': 'image/tiff', '.jxl': 'image/jxl', '.jp2': 'image/jp2', '.cur': 'image/x-icon',
    '.3g2': 'video/3gpp2', '.3gpp': 'video/3gpp', '.3gpp2': 'video/3gpp2', '.ogv': 'video/ogg',
    '.qt': 'video/quicktime', '.mts': 'video/mp2t', '.m2ts': 'video/mp2t', '.m2t': 'video/mp2t', '.mpe': 'video/mpeg',
    '.weba': 'audio/webm', '.m4b': 'audio/mp4', '.m4r': 'audio/mp4', '.oga': 'audio/ogg', '.adts': 'audio/aac',
    '.aif': 'audio/aiff', '.aiff': 'audio/aiff', '.mka': 'audio/x-matroska', '.mp2': 'audio/mpeg', '.ac3': 'audio/ac3'
  };
  const VIEWER_CHUNK_SIZE = 512 * 1024;
  const VIEWER_LIMITS = { image: 16 * 1024 * 1024, video: 48 * 1024 * 1024, audio: 24 * 1024 * 1024 };
  const THUMB_IMAGE_LIMIT = VIEWER_LIMITS.image;
  const THUMB_VIDEO_LIMIT = 8 * 1024 * 1024;

  const QUICK_TOOLS = [
    { key: 'empty', label: '空目录清理', tint: 'cyan', icon: 'broom' },
    { key: 'large', label: '大文件', tint: 'purple', icon: 'trend' },
    { key: 'cache', label: '缓存清理', tint: 'green', icon: 'cache' }
  ];

  const SCOPES = {
    recent: { title: '最近文件', icon: 'clock' },
    large: { title: '大文件', icon: 'trend' },
    hidden: { title: '隐藏文件', icon: 'eyeOff' },
    empty: { title: '空目录清理', icon: 'broom' },
    cache: { title: '缓存清理', icon: 'cache' }
  };

  const paths = {
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.4"/><path d="m16 16 4.5 4.5"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.7-3L3.5 10M3.5 10V5.4M3.5 10H8M4 13a8 8 0 0 0 14.7 3l1.8-2M20.5 14v4.6M20.5 14H16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.3M12 19.2v2.3M4.6 4.6l1.6 1.6m11.6 11.6 1.6 1.6M2.5 12h2.3m14.4 0h2.3M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/>',
    moon: '<path d="M20.2 14.2A8.4 8.4 0 0 1 9.8 3.8a8.5 8.5 0 1 0 10.4 10.4Z"/>',
    home: '<path d="M3.8 11.4 12 4.7l8.2 6.7M6.2 10.2v9.2h11.6v-9.2M9.8 19.4v-5h4.4v5"/>',
    folder: '<path d="M3.5 7.4A2.4 2.4 0 0 1 5.9 5h4.2l2 2.2h6a2.4 2.4 0 0 1 2.4 2.4v8.5a2.4 2.4 0 0 1-2.4 2.4H5.9a2.4 2.4 0 0 1-2.4-2.4V7.4Z"/>',
    storage: '<path d="M6.5 4h9.2l3 3.2V20h-12V4Z"/><path d="M9.5 8v3.2M12.5 8v3.2M15.5 8v3.2M9.5 15.2h5"/>',
    cache: '<path d="M5 7.5c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3Z"/><path d="M5 7.5v4c0 1.7 3.1 3 7 3s7-1.3 7-3v-4M5 11.5v4c0 1.7 3.1 3 7 3 1.1 0 2.1-.1 3-.3"/>',
    trash: '<path d="M4 7h16M9 7V4.8h6V7m3 0-.8 12.2H6.8L6 7m4 3v5m4-5v5"/>',
    tool: '<path d="M4 7h7m4 0h5M4 12h3m4 0h9M4 17h6m4 0h6"/><circle cx="13" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="12" cy="17" r="2"/>',
    thought: '<path d="M9.3 18.5h5.4M10.4 21h3.2M7.9 15.6a6 6 0 1 1 8.2 0c-.7.5-1.1 1.2-1.3 2.1H9.2c-.2-.9-.6-1.6-1.3-2.1Z"/>',
    copy: '<rect x="8.5" y="8.5" width="10.5" height="11" rx="2"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-6.5a2 2 0 0 0-2 2v8.5a2 2 0 0 0 2 2h1"/>',
    cut: '<circle cx="6.5" cy="6.5" r="2.4"/><circle cx="6.5" cy="17.5" r="2.4"/><path d="M8.5 8 19.5 18M8.5 16 19.5 6"/>',
    paste: '<rect x="6" y="4.5" width="12" height="16" rx="2"/><path d="M9.5 4.5V3h5v1.5M9 10h6m-6 3.5h4"/>',
    shapes: '<circle cx="8" cy="8" r="3"/><rect x="13" y="5" width="6" height="6" rx="1"/><path d="m8 13.5 3.5 5h-7L8 13.5Zm7 .2v5m-2.5-2.5h5"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 10.6v5.2M12 7.6v.2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    chevronRight: '<path d="m9 6 6 6-6 6"/>',
    chevronLeft: '<path d="m15 6-6 6 6 6"/>',
    more: '<circle cx="5.5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    grid: '<rect x="5" y="5" width="4.5" height="4.5" rx=".7" fill="currentColor" stroke="none"/><rect x="14.5" y="5" width="4.5" height="4.5" rx=".7" fill="currentColor" stroke="none"/><rect x="5" y="14.5" width="4.5" height="4.5" rx=".7" fill="currentColor" stroke="none"/><rect x="14.5" y="14.5" width="4.5" height="4.5" rx=".7" fill="currentColor" stroke="none"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    arrowUp: '<path d="M12 19V5m0 0-6 6m6-6 6 6"/>',
    arrowDown: '<path d="M12 5v14m0 0 6-6m-6 6-6-6"/>',
    filter: '<path d="M4 5.5h16l-6.2 7.4v5.4l-3.6 1.4v-6.8L4 5.5Z"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4.5 17 5-5 3.2 3.2 2.4-2.4 4.4 4.4"/>',
    video: '<rect x="3.5" y="5.5" width="13" height="13" rx="2.5"/><path d="m16.5 10 4-2.2v8.4l-4-2.2z"/>',
    audio: '<path d="M9 17.5V6l9-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="15.5" cy="15.5" r="2.5"/>',
    doc: '<path d="M6 3.8h8l4 4v12.4H6V3.8Z"/><path d="M14 4v4h4M9 12.5h6m-6 3h4"/>',
    zip: '<path d="M6 3.8h8l4 4v12.4H6V3.8Z"/><path d="M14 4v4h4M10 7.5h2m-2 3h2m-2 3h2m-2 3h2"/>',
    download: '<path d="M12 4v10m0 0 4-4m-4 4-4-4M5 19h14"/>',
    aiNotes: '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M7 9h4m-4 4h7m-7 4h5"/><path d="M18 2c.6 3 1.2 4 4 4.5-2.8.5-3.4 1.5-4 4.5-.6-3-1.2-4-4-4.5C16.8 6 17.4 5 18 2Z" fill="currentColor" stroke-width="1.2"/>',
    chat: '<path d="M4 5h10a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H9l-3.5 2.5V13H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/><path d="M16 9h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-1v2.5L15.5 17H11a2 2 0 0 1-1.5-.7"/>',
    package: '<path d="M5.5 10.5a6.5 6.5 0 0 1 13 0V19h-13v-8.5Z"/><path d="m7.5 5-1.2-2m10.2 2 1.2-2"/><circle cx="9.3" cy="11.5" r=".8" fill="currentColor" stroke="none"/><circle cx="14.7" cy="11.5" r=".8" fill="currentColor" stroke="none"/>',
    chart: '<path d="M4 19V5m0 14h16M7.5 15.5v-4m4 4V7m4 8v-6m4 6V4.5"/>',
    broom: '<path d="m14.3 4.2 5.5 5.5M12.5 8.2 5 15.7c-1.2 1.2-1.8 3.2-2 4.3 1.1-.2 3.1-.8 4.3-2l7.5-7.5M8.5 15l3 3m-.5-5.5 3 3"/>',
    trend: '<path d="m4 16 5-5 3 3 7-8m0 0h-4m4 0v4"/>',
    eyeOff: '<path d="M3 3l18 18M10.6 6.2A9.5 9.5 0 0 1 12 6c5 0 8.5 3.8 9.5 5.5-.4.7-1.2 1.8-2.4 2.8M6.3 8.2C4.5 9.4 3.3 11 2.5 11.5 3.5 13.2 7 17 12 17c1.2 0 2.3-.2 3.3-.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    expand: '<path d="M9 4H4v5m0-5 6 6m5-5h5v5m0-5-6 6M9 20H4v-5m0 5 6-6m5 6h5v-5m0 5-6-6"/>',
    check: '<path d="m5 12.5 4.3 4.3L19 7.2"/>',
    restore: '<path d="M4 4v5h5M4.8 9A8 8 0 1 1 6 17.5"/>',
    link: '<path d="M9.5 14.5 14.5 9.5m-7 2.5H6a3 3 0 0 1 0-6h4m4 12h4a3 3 0 0 0 0-6h-1.5"/>',
    file: '<path d="M6 3.8h8l4 4v12.4H6V3.8Z"/><path d="M14 4v4h4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    lock: '<rect x="5.2" y="10.4" width="13.6" height="9.4" rx="2"/><path d="M8.2 10.4V8a3.8 3.8 0 0 1 7.6 0v2.4"/>',
    play: '<path d="m8.2 4.8 10.6 7.2-10.6 7.2V4.8Z"/>',
    warning: '<path d="M12 3.8 21 19H3L12 3.8Z"/><path d="M12 9v4.5m0 2.4v.1"/>'
  };

  function icon(name, className = '') {
    return `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.file}</svg>`;
  }

  function emptyCounts() {
    return { files: 0, totalBytes: 0, emptyDirs: 0, hiddenCount: 0 };
  }

  function emptyBrowse() {
    return {
      mode: 'directory', category: '', dirPath: '', extension: '', types: [],
      query: '', sortBy: 'name', reverse: false, items: [], total: 0, offset: 0, more: false,
      loading: false, listing: 'queued', searchOpen: false, error: '', partial: false, cleanup: null
    };
  }

  function emptyViewer() {
    return {
      status: 'idle', path: '', type: '', format: '', url: '', text: '', truncated: false,
      size: 0, entries: [], total: 0, supported: true, message: '', progress: 0,
      totalBytes: 0, error: '', archiveEntry: null
    };
  }

  const state = {
    theme: 'dark',
    opticalTheme: 'ice',
    fastScan: true,
    view: 'home',
    rootPath: '/',
    status: null,
    starting: false,
    statusLoaded: false,
    cancelling: false,
    sheet: null,
    dialog: null,
    detailOpen: false,
    selected: null,
    viewer: emptyViewer(),
    videoFullscreen: false,
    imageFullscreen: null,
    toast: '',
    error: '',
    cleanupNotice: null,
    pendingFocus: null,
    locations: [{ key: 'root', label: '容器根目录', path: '/', hint: '容器文件系统 /', icon: 'storage' }],
    quickHidden: [],
    columnWidths: null,
    columnOrder: ['name', 'date', 'type', 'size'],
    home: {
      loaded: false, categories: [], recent: [], counts: emptyCounts(),
      busy: false
    },
    browse: emptyBrowse(),
    analysis: {
      path: '/', items: [], total: 0, offset: 0, more: false, overview: null,
      loading: false, listing: 'queued', revision: null, error: ''
    },
    trash: { loading: false, loaded: false, items: [], error: '', sortBy: 'modified', reverse: false },
    ai: { providers: [], models: [], providerId: '', model: '', loading: false, error: '', ready: false },
    chat: { mode: 'readonly', messages: [], history: [], draft: '', busy: false, error: '', scrollToEnd: false, atBottom: true, showJumpBottom: false, stopRequested: false, activeHandleId: '', permission: null, deleteConfirm: null, checkpointMenu: null, checkpointBusy: false, usage: { input: 0, output: 0 }, sessions: [], currentId: '', historyOpen: false },
    notes: { entries: {}, file: '', loading: false, generating: false, error: '', status: '', auto: false, expanded: true, attempted: new Set(), stopRequested: false, activeHandleId: '' },
    guide: { open: false, step: 0, seen: false, initial: false },
    selection: { active: false, paths: [] },
    trashSelection: { active: false, ids: [] },
    clipboard: { mode: '', paths: [] },
    clipboardBusy: false
  };

  function emptyTrashState() {
    return { loading: false, loaded: false, items: [], error: '', sortBy: 'modified', reverse: false };
  }

  function emptyTrashSelection() {
    return { active: false, ids: [] };
  }

  let scanTimer = null;
  let activePoll = null;
  let pollFailures = 0;
  let toastTimer = null;
  let errorTimer = null;
  let searchTimer = null;
  let chatStreamTimer = null;
  let longPressTimer = null;
  let longPressOrigin = null;
  let suppressClickUntil = 0;
  let chatPersistTimer = null;
  let chatHostSaveChain = Promise.resolve();
  let browseSeq = 0;
  let analysisSeq = 0;
  let homeSeq = 0;
  let viewerSeq = 0;
  let activeViewerUrl = '';
  let imageGesture = null;
  let suppressImageClickUntil = 0;
  let chatPermissionSeq = 0;
  let checkpointSeq = 0;

  const isRunning = () => state.status?.state === 'running';
  const canManage = () => !state.starting && state.status?.state === 'completed';
  const needsInitialScan = () => !state.status?.jobId;

  function esc(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
  }

  const decimalFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });
  const countFormat = new Intl.NumberFormat('zh-CN');

  function formatBytes(value) {
    if (!Number.isFinite(value) || value <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
    const amount = value / 1024 ** index;
    return `${decimalFormat.format(amount)} ${units[index]}`;
  }

  function formatCount(value) {
    return countFormat.format(value || 0);
  }

  function pad2(value) { return String(value).padStart(2, '0'); }

  function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function formatRecentTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
    if (value >= startToday) return `今天 ${time}`;
    if (value >= startToday - 86400000) return `昨天 ${time}`;
    return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${time}`;
  }

  function categoryLabel(category) {
    return CATEGORY_LABELS[category] || CATEGORY_LABELS.other;
  }

  function pathLabel(value) {
    return value.split('/').filter(Boolean).at(-1) || value || '/';
  }

  function withinPath(candidate, root) {
    if (!candidate || !root) return false;
    if (root === '/') return candidate.startsWith('/');
    return candidate === root || candidate.startsWith(root + '/');
  }

  function readCachedPrefs() {
    try {
      const raw = window.localStorage?.getItem?.(PREF_KEY);
      const prefs = raw ? JSON.parse(raw) : null;
      return prefs && typeof prefs === 'object' && !Array.isArray(prefs) ? prefs : {};
    } catch { return {}; }
  }

  function cachePrefs(prefs) {
    try {
      window.localStorage?.setItem?.(PREF_KEY, JSON.stringify({ ...prefs, themeVersion: 2, columnWidthsVersion: 3, guideSeen: state.guide.seen, guideVersion: GUIDE_VERSION }));
    } catch { /* 宿主 WebView 可能禁用本地存储 */ }
  }

  function applyPrefs(prefs) {
    if (prefs.theme === 'light' || prefs.theme === 'dark') state.theme = prefs.theme;
    if (Array.isArray(prefs.quickHidden)) {
      state.quickHidden = prefs.quickHidden.filter(key => HOME_SHORTCUTS.some(item => item.key === key));
    }
    const columns = ['name', 'date', 'type', 'size'];
    if (Array.isArray(prefs.columnOrder) && prefs.columnOrder.length === columns.length && columns.every(key => prefs.columnOrder.includes(key))) {
      state.columnOrder = [...prefs.columnOrder];
    }
    if (prefs.columnWidths && columns.every(key => typeof prefs.columnWidths[key] === 'string' && /^\d+(?:\.\d+)?px$/.test(prefs.columnWidths[key]))) {
      state.columnWidths = { ...prefs.columnWidths };
    }
    if (typeof prefs.aiNotesAuto === 'boolean') state.notes.auto = prefs.aiNotesAuto;
    if (typeof prefs.aiNotesExpanded === 'boolean') state.notes.expanded = prefs.aiNotesExpanded;
    if (typeof prefs.fastScan === 'boolean') state.fastScan = prefs.fastScan;
    if (typeof prefs.aiProviderId === 'string') state.ai.providerId = prefs.aiProviderId;
    if (typeof prefs.aiModel === 'string') state.ai.model = prefs.aiModel;
    if (['rose', 'iris', 'ice', 'amber'].includes(prefs.opticalTheme)) state.opticalTheme = prefs.opticalTheme;
  }

  let pagePrefs = {};

  async function savePrefs(patch) {
    pagePrefs = { ...pagePrefs, ...patch };
    cachePrefs(pagePrefs);
    try {
      await invoke('ui.prefs.set', patch);
      return true;
    } catch {
      notify('设置未能保存到插件数据，重新打开前请重试。');
      return false;
    }
  }

  async function loadLocations() {
    const locations = [{ key: 'root', label: '容器根目录', path: '/', hint: 'AiCode 容器文件系统 /', icon: 'storage' }];
    try {
      if (typeof window.aicode?.context === 'function') {
        const ctx = await window.aicode.context();
        if (ctx?.home && ctx.home !== '/' && !locations.some(item => item.path === ctx.home)) {
          locations.push({ key: 'home', label: '容器用户目录', path: ctx.home, hint: `${ctx.home}（容器内）- 不含 AiCode 工作区和手机共享存储`, icon: 'home' });
        }
      }
    } catch { /* 上下文不可用时保留根目录 */ }
    state.locations = locations;
  }

  function defaultBrowseRoot() {
    const home = state.locations.find(item => item.key === 'home');
    if (home && withinPath(home.path, state.status?.rootPath || '/')) return home.path;
    return state.status?.rootPath || '/';
  }

  function entryTint(entry) {
    if (entry.kind === 'directory') return 'blue';
    const byCategory = {
      image: 'purple', video: 'pink', audio: 'yellow', document: 'blue', config: 'blue', source: 'teal',
      archive: 'cyan', package: 'orange', database: 'cyan',
      logs: 'slate', cache: 'slate', link: 'purple', folder: 'blue'
    };
    return byCategory[entry.category] || 'slate';
  }

  function entryIcon(entry) {
    if (entry.kind === 'directory') return 'folder';
    if (entry.kind === 'symlink') return 'link';
    const byCategory = {
      image: 'image', video: 'video', audio: 'audio', document: 'doc', config: 'doc', source: 'doc',
      archive: 'zip', package: 'package', database: 'storage', logs: 'doc'
    };
    return byCategory[entry.category] || 'file';
  }

  function entryTag(entry) {
    if (entry.kind !== 'directory') return '';
    const lowerName = entry.name.toLowerCase();
    const special = {
      alarms: '闹钟铃声', android: '系统与应用数据', backup: '备份目录', backups: '备份目录',
      dcim: '图片目录', pictures: '图片目录', download: '下载目录', downloads: '下载目录',
      music: '音乐目录', movies: '视频目录', documents: '文档目录'
    };
    if (special[lowerName]) return special[lowerName];
    if (entry.category === 'dependency') return '依赖目录';
    if (entry.category === 'build') return '构建目录';
    if (entry.category === 'repository') return '版本数据';
    if (entry.category === 'cache') return '缓存目录';
    if (entry.category === 'logs') return '日志目录';
    if (entry.name.startsWith('.')) return '隐藏目录';
    return '';
  }

  function entryType(entry) {
    if (entry.kind === 'directory') return entryTag(entry) || '文件夹';
    const suffix = entry.kind === 'file' && entry.name.match(/^.+\.(\w{1,10})$/);
    return suffix ? suffix[1].toUpperCase() : categoryLabel(entry.category);
  }

  function entrySize(entry, field = 'size') {
    if (!entry) return '';
    if (entry.folded) return '未展开';
    if (entry.kind === 'directory' && state.status?.state !== 'completed') {
      if (!entry[field]) return isRunning() ? '统计中' : '未确定';
      return `≥ ${formatBytes(entry[field])}`;
    }
    return formatBytes(entry[field]);
  }

  function withTimeout(promise, ms, message) {
    let timer = null;
    const timeout = new Promise((_, reject) => {
      timer = window.setTimeout(() => reject(new Error(message)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timer));
  }

  async function invoke(handler, args = {}) {
    for (let attempt = 0; attempt < 40 && typeof window.aicode?.invoke !== 'function'; attempt += 1) {
      await new Promise(resolve => window.setTimeout(resolve, 50));
    }
    if (typeof window.aicode?.invoke !== 'function') throw new Error('AiCode 页面桥接尚未就绪，请重新打开插件页面。');
    if (!/^ui\.(files\.|trash\.|scan\.(start|expand)$)/.test(handler)) return window.aicode.invoke(handler, args);
    // 预览与写操作共享同一把锁；桥接若不再响应，超时后必须释放队列，否则之后所有查看都会永久排队。
    const request = fileQueue.then(() => withTimeout(
      Promise.resolve().then(() => window.aicode.invoke(handler, args)),
      30000,
      '读取文件超时，请重试或重新打开插件页面。'
    ));
    fileQueue = request.catch(() => {});
    return request;
  }

  let fileQueue = Promise.resolve();

  function updateToastDom() {
    const root = document.getElementById('toast-root');
    if (!root) { render(); return; }
    root.innerHTML = toastHtml() + errorHtml();
  }

  function notify(message) {
    state.toast = message;
    state.error = '';
    updateToastDom();
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { state.toast = ''; toastTimer = null; updateToastDom(); }, 2600);
  }

  function showError(error) {
    state.error = error instanceof Error ? error.message : String(error);
    state.toast = '';
    updateToastDom();
    if (errorTimer !== null) window.clearTimeout(errorTimer);
    errorTimer = window.setTimeout(() => { state.error = ''; errorTimer = null; updateToastDom(); }, 6000);
  }

  function toastHtml() {
    return state.toast ? `<div class="toast" role="status" aria-live="polite">${esc(state.toast)}</div>` : '';
  }

  function errorHtml() {
    return state.error ? `<div class="error-banner" role="alert">${esc(state.error)}<button class="text-link" data-action="clear-error">关闭</button></div>` : '';
  }

  function clearSearchTimer() {
    if (searchTimer !== null) { window.clearTimeout(searchTimer); searchTimer = null; }
  }

  function closeAllOverlays() {
    clearSearchTimer();
    resetViewer();
    state.sheet = null;
    state.dialog = null;
    state.detailOpen = false;
    state.selected = null;
  }

  function back() {
    if (state.guide.open) {
      if (state.guide.initial) {
        try { void window.aicode?.ui?.close?.(); } catch { /* 宿主不支持时保持在引导页 */ }
        return true;
      }
      closeGuide();
      return true;
    }
    if (state.statusLoaded && needsInitialScan() && state.view !== 'chat') return false;
    if (state.view === 'trash' && state.trashSelection.active) {
      clearTrashSelection();
      render();
      return true;
    }
    if (state.chat.permission) {
      if (settleChatPermission('cancel')) { render(); return true; }
    }
    if (state.chat.deleteConfirm) {
      if (settleChatDeleteConfirm({ confirmed: false, message: '用户取消了删除，未进入执行模式，未修改文件。' })) { render(); return true; }
    }
    if (state.dialog) closeDialog();
    else if (state.videoFullscreen) { setVideoFullscreen(false); return true; }
    else if (state.imageFullscreen) { state.imageFullscreen = null; imageGesture = null; render(); }
    else if (state.detailOpen && state.viewer.archiveEntry) backToArchive();
    else if (state.detailOpen && state.viewer.folder) changeArchiveFolder(parentFolder(state.viewer.folder));
    else if (state.detailOpen) closeDetail();
    else if (state.sheet) closeSheet();
    else if (state.view === 'browse' && state.browse.searchOpen) closeSearch();
    else if (state.view === 'browse' && state.browse.mode === 'directory' && state.browse.dirPath !== state.status?.rootPath && state.browse.dirPath !== defaultBrowseRoot()) {
      const path = state.browse.dirPath.slice(0, state.browse.dirPath.lastIndexOf('/')) || '/';
      void enterBrowseMode('directory', { path, keepSort: true });
    } else if (state.view !== 'home') void switchView('home');
    else return false;
    return true;
  }

  function subpage() {
    if (state.guide.open) return 'guide';
    if (state.statusLoaded && needsInitialScan() && state.view !== 'chat') return 'scan-start';
    if (state.dialog) return 'dialog';
    if (state.detailOpen) return 'detail';
    if (state.sheet) return state.sheet.type;
    return '';
  }

  let lastPage = '';
  let previousList = '';
  let listScroll = 0;
  let detailScroll = 0;

  function syncViewportHeight() {
    const height = window.visualViewport?.height || window.innerHeight || document.documentElement?.clientHeight || 0;
    if (height > 0) {
      document.documentElement?.style?.setProperty?.('--csm-viewport-height', `${Math.round(height)}px`);
      if (state.view === 'chat') app.style.setProperty('--chat-vh', `${Math.round(height)}px`);
    }
    return height;
  }

  function syncPageHeight() {
    const settings = state.sheet?.type === 'settings';
    if (!settings && (state.statusLoaded || state.guide.open)) return;
    const height = syncViewportHeight();
    if (height > 0) app.style.setProperty(settings ? '--settings-height' : '--loading-height', `${Math.round(height)}px`);
  }

  syncViewportHeight();
  window.addEventListener('resize', syncPageHeight);
  window.visualViewport?.addEventListener('resize', syncPageHeight);
  window.visualViewport?.addEventListener('scroll', syncPageHeight);

  function shellHtml() {
    const toast = `<div id="toast-root">${toastHtml()}${errorHtml()}</div>`;
    if (!state.statusLoaded && !state.guide.open) {
      syncPageHeight();
      return `<div class="subpage subpage-scan-start loading-page"><section class="loading-card" aria-label="读取扫描记录" aria-busy="true"><span class="loading-mark">${icon('storage')}</span><div class="loading-copy"><strong>正在准备容器空间管理</strong><span>正在读取扫描记录…</span></div><span class="loading-spinner" aria-hidden="true"></span><p>这里只读取容器内扫描索引，不会自动开始扫描或修改文件。</p></section></div>${toast}`;
    }
    if (subpage()) {
      const page = subpage();
      const body = page === 'guide' ? guidePageHtml()
        : page === 'scan-start' ? scanStartPageHtml()
          : state.dialog ? dialogHtml()
            : state.detailOpen ? detailPageHtml()
              : sheetHtml();
      if (page === 'settings') syncPageHeight();
      return `<div class="subpage subpage-${page}">${body}</div>${toast}`;
    }
    return `<div class="app-shell">
      ${topbarHtml()}
      <div id="scan-chip" class="scan-chip-slot">${scanChipHtml()}</div>
      <div id="page-content" class="page-content">${pageHtml()}</div>
    </div>
    ${bottomNavHtml()}${toast}`;
  }

  function render() {
    const active = document.activeElement;
    const focusId = active?.id;
    const restoreFocus = focusId === 'browse-search-input' || focusId === 'dialog-input' || focusId === 'chat-input';
    const selectionStart = restoreFocus && typeof active.selectionStart === 'number' ? active.selectionStart : null;
    const selectionEnd = restoreFocus && typeof active.selectionEnd === 'number' ? active.selectionEnd : null;
    const nav = app.querySelector('.bottom-nav');

    if (document.body) {
      document.body.style.backgroundColor = state.theme === 'light' ? '#eef3fa' : '#0a1020';
    }
    if (document.documentElement) document.documentElement.dataset.csmTheme = state.theme;
    if (opticalStage) {
      opticalStage.theme = state.opticalTheme;
      opticalStage.setColorMode?.(state.theme);
    }

    const nextPage = subpage();
    const listKey = [state.view, state.status?.jobId, state.browse.mode, state.browse.category, state.browse.dirPath, state.browse.offset, state.analysis.path].join('\n');
    if (!lastPage && nextPage) listScroll = window.scrollY || 0;
    if (lastPage === 'detail' && nextPage === 'dialog') detailScroll = window.scrollY || 0;
    const sameList = nextPage === lastPage && listKey === previousList;
    const scroll = sameList ? window.scrollY || 0
      : nextPage === 'detail' && lastPage === 'dialog' ? detailScroll
      : !nextPage && previousList === listKey ? listScroll : 0;
    const horizontalScroll = sameList ? app.querySelector('.file-table-scroll')?.scrollLeft || 0 : 0;
    const chatScroll = state.view === 'chat' && sameList ? app.querySelector('.chat-body')?.scrollTop || 0 : 0;
    const chatFocused = state.view === 'chat' && (focusId === 'chat-input' || state.pendingFocus === 'chat-input');
    lastPage = nextPage;
    previousList = listKey;
    unmountReader();
    app.className = `space-app theme-${state.theme} view-${state.view}${chatFocused ? ' chat-input-focus' : ''}`;
    if (state.view === 'chat' && window.visualViewport) app.style.setProperty('--chat-vh', `${Math.round(window.visualViewport.height)}px`);
    else app.style.removeProperty?.('--chat-vh');
    app.style.setProperty('--file-columns', activeColumns());
    if (state.columnWidths) app.style.setProperty('--file-table-width', tableWidthValue(state.columnWidths));
    else app.style.removeProperty?.('--file-table-width');
    const chatScrollMemory = {};
    if (state.view === 'chat') app.querySelectorAll('[data-chat-scroll]').forEach(node => { chatScrollMemory[node.dataset.chatScroll] = node.scrollTop; });
    const html = shellHtml();
    if (nav && !nextPage && state.statusLoaded) {
      const template = document.createElement('template');
      template.innerHTML = html;
      const fresh = template.content.querySelector('.bottom-nav');
      nav.style.cssText = fresh.style.cssText;
      const action = fresh.querySelector('.active')?.dataset.action;
      for (const button of nav.querySelectorAll('button')) {
        const active = button.dataset.action === action;
        button.classList.toggle('active', active);
        if (active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      }
      app.querySelector('.app-shell').replaceWith(template.content.querySelector('.app-shell'));
      app.querySelector('#toast-root').replaceWith(template.content.querySelector('#toast-root'));
    } else app.innerHTML = html;
    if (state.view === 'chat') {
      app.querySelectorAll('[data-chat-scroll]').forEach(node => {
        const top = chatScrollMemory[node.dataset.chatScroll];
        if (typeof top === 'number') node.scrollTop = top;
      });
    }
    if (horizontalScroll) {
      const scrollBox = app.querySelector('.file-table-scroll');
      if (scrollBox) scrollBox.scrollLeft = horizontalScroll;
    }
    mountReader();
    const fullscreenVideo = fullscreenVideoSection();
    if (fullscreenVideo) bindFullscreenVideo(fullscreenVideo);
    if (state.view === 'chat') {
      window.scrollTo?.(0, 0);
      const chatBox = app.querySelector('.chat-body');
      if (chatBox) {
        const maxScroll = Math.max(0, Number(chatBox.scrollHeight || 0) - Number(chatBox.clientHeight || 0));
        const targetTop = state.chat.scrollToEnd ? maxScroll : Math.max(0, Math.min(maxScroll, chatScroll || 0));
        chatBox.scrollTop = targetTop;
        state.chat.scrollToEnd = false;
        syncChatScrollState(chatBox);
      }
    } else {
      window.scrollTo?.(0, scroll);
    }

    const pendingId = state.pendingFocus;
    state.pendingFocus = null;
    const targetId = pendingId || (restoreFocus ? focusId : null);
    const target = targetId ? document.getElementById(targetId) : null;
    if (target) {
      target.focus({ preventScroll: true });
      if (typeof target.setSelectionRange === 'function') {
        if (pendingId) {
          try { target.setSelectionRange(target.value.length, target.value.length); } catch { /* 某些输入类型不支持选区 */ }
        } else if (selectionStart !== null && selectionEnd !== null) {
          try { target.setSelectionRange(selectionStart, selectionEnd); } catch { /* 某些输入类型不支持选区 */ }
        }
      }
    }
    syncChatPermissionOverlay();
    observeThumbnails();
  }

  function syncChatPermissionOverlay() {
    const root = document.getElementById('chat-permission-root');
    if (!root) return;
    root.dataset.theme = state.theme === 'light' ? 'light' : 'dark';
    root.innerHTML = chatPermissionHtml();
  }

  function scanChipHtml() {
    if (state.starting) {
      return `<div class="scan-chip"><span class="scan-spinner" aria-hidden="true"></span><span class="scan-chip-text">正在启动扫描…</span></div>`;
    }
    const status = state.status;
    if (!status) return '';
    if (status.state === 'running') {
      const cancelling = state.cancelling || status.cancelRequested;
      return `<div class="scan-chip" role="status" aria-live="polite">
        <span class="scan-spinner" aria-hidden="true"></span>
        <span class="scan-chip-text">正在扫描 <strong>${formatCount(status.progress.scannedEntries)}</strong> 项</span>
        <button class="scan-chip-action" data-action="open-analysis">空间分析</button>
        <button class="scan-chip-action cancel" data-action="cancel-scan" ${cancelling ? 'disabled' : ''}>${cancelling ? '取消中…' : '取消'}</button>
      </div>`;
    }
    if (status.state === 'failed') {
      return `<div class="scan-chip error" role="status"><span class="scan-chip-text">扫描失败：${esc(status.error || '未知错误')}</span><button class="scan-chip-action" data-action="rescan-top">重试</button></div>`;
    }
    if (status.state === 'cancelled') {
      return `<div class="scan-chip muted" role="status"><span class="scan-chip-text">已取消 · 当前结果只读</span><button class="scan-chip-action" data-action="rescan-top">重新扫描</button></div>`;
    }
    const { errorCount, foldedCount } = status.progress;
    if (errorCount > 0 || foldedCount > 0) {
      const message = foldedCount > 0 ? `快速扫描完成 · 已折叠 ${formatCount(foldedCount)} 个目录` : '扫描完成';
      return `<div class="scan-chip ${errorCount ? 'warn' : 'muted'}" role="status">
        <span class="scan-chip-text">${message}${errorCount ? ` · ${formatCount(errorCount)} 项不可读` : ''}</span>
        ${foldedCount ? '<button class="scan-chip-action" data-action="expand-scan">继续完整扫描</button>' : ''}
        ${errorCount ? '<button class="scan-chip-action" data-action="open-analysis">查看</button>' : '<button class="scan-chip-action" data-action="open-sheet" data-sheet="settings">设置</button>'}
      </div>`;
    }
    return '';
  }

  function updateScanChip() {
    const node = document.getElementById('scan-chip');
    if (!node) return;
    const html = scanChipHtml();
    if (node.innerHTML !== html) node.innerHTML = html;
  }

  function topbarHtml() {
    if (state.view === 'home') {
      return `<header class="topbar">
        <button class="icon-btn" data-action="open-drawer" aria-label="打开设置">${icon('settings')}</button>
        <h1 class="topbar-title">我的文件</h1>
        <div class="topbar-actions">
          <button class="icon-btn round" data-action="ai-refresh-notes" aria-label="刷新列表并用 AI 重新生成当前页说明" title="重新生成当前页 AI 说明" ${state.notes.generating ? 'disabled' : ''}>${icon('aiNotes')}</button>
          <button class="icon-btn round" data-action="open-search" aria-label="全局搜索">${icon('search')}</button>
          <button class="icon-btn round" data-action="confirm-rescan" aria-label="重新扫描">${icon('refresh')}</button>
          <button class="icon-btn round" data-action="toggle-theme" aria-label="${state.theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}">${icon(state.theme === 'dark' ? 'sun' : 'moon')}</button>
        </div>
      </header>`;
    }
    if (state.view === 'browse' && state.selection.active) {
      const items = state.browse.items || [];
      const all = items.length > 0 && items.every(item => state.selection.paths.includes(item.path));
      return `<header class="topbar selection-topbar">
        <button class="icon-btn" data-action="selection-exit" aria-label="退出多选">${icon('close')}</button>
        <h1 class="topbar-title">已选 ${state.selection.paths.length} 项</h1>
        <div class="topbar-actions"><button class="mini-btn" data-action="selection-all">${all ? '取消全选' : '全选'}</button></div>
      </header>`;
    }
    if (state.view === 'browse') {
      return `<header class="topbar">
        <button class="icon-btn" data-action="open-drawer" aria-label="打开设置">${icon('settings')}</button>
        <button class="topbar-title-group" data-action="open-sheet" data-sheet="location" aria-label="选择存储位置">
          <span class="topbar-title">${esc(browseTitle())}</span>
          <span class="title-chevron">${icon('chevronDown')}</span>
        </button>
        <div class="topbar-actions">
          <button class="icon-btn" data-action="ai-refresh-notes" aria-label="刷新列表并用 AI 重新生成当前页说明" title="重新生成当前页 AI 说明" ${state.notes.generating ? 'disabled' : ''}>${icon('aiNotes')}</button>
          <button class="icon-btn" data-action="refresh-browse" aria-label="刷新当前目录">${icon('refresh')}</button>
          <button class="icon-btn" data-action="open-search" aria-label="搜索">${icon('search')}</button>
          <button class="icon-btn" data-action="open-sheet" data-sheet="sort" aria-label="筛选与排序">${icon('filter')}</button>
          <button class="icon-btn" data-action="open-sheet" data-sheet="create" aria-label="新建">${icon('plus')}</button>
        </div>
      </header>`;
    }
    if (state.view === 'chat') {
      return `<header class="topbar">
        <button class="icon-btn" data-action="open-drawer" aria-label="打开设置">${icon('settings')}</button>
        <h1 class="topbar-title">AI 对话</h1>
        <div class="topbar-actions">
          <button class="icon-btn round" data-action="chat-clear" aria-label="清空对话">${icon('trash')}</button>
          <button class="icon-btn round" data-action="toggle-theme" aria-label="切换主题">${icon(state.theme === 'dark' ? 'sun' : 'moon')}</button>
        </div>
      </header>`;
    }
    if (state.view === 'analysis') {
      return `<header class="topbar">
        <button class="icon-btn" data-action="open-drawer" aria-label="打开设置">${icon('settings')}</button>
        <h1 class="topbar-title">存储分析</h1>
        <div class="topbar-actions">
          <button class="icon-btn round" data-action="ai-refresh-notes" aria-label="刷新列表并用 AI 重新生成当前页说明" title="重新生成当前页 AI 说明" ${state.notes.generating ? 'disabled' : ''}>${icon('aiNotes')}</button>
          <button class="icon-btn round" data-action="confirm-rescan" aria-label="重新扫描">${icon('refresh')}</button>
          <button class="icon-btn round" data-action="toggle-theme" aria-label="切换主题">${icon(state.theme === 'dark' ? 'sun' : 'moon')}</button>
        </div>
      </header>`;
    }
    if (state.view === 'trash' && state.trashSelection.active) return trashTopbarHtml();
    return `<header class="topbar">
      <button class="icon-btn" data-action="open-drawer" aria-label="打开设置">${icon('settings')}</button>
      <h1 class="topbar-title">回收站</h1>
      <div class="topbar-actions">
        <button class="icon-btn round" data-action="refresh-trash" aria-label="刷新回收站">${icon('refresh')}</button>
      </div>
    </header>`;
  }

  function trashTopbarHtml() {
    const items = state.trash.items || [];
    const all = items.length > 0 && items.every(item => state.trashSelection.ids.includes(item.id));
    return `<header class="topbar selection-topbar">
      <button class="icon-btn" data-action="trash-selection-exit" aria-label="退出多选">${icon('close')}</button>
      <h1 class="topbar-title">已选 ${state.trashSelection.ids.length} 项</h1>
      <div class="topbar-actions"><button class="mini-btn" data-action="trash-selection-all">${all ? '取消全选' : '全选'}</button></div>
    </header>`;
  }

  function bottomNavHtml() {
    const homeActive = state.view === 'home';
    const browseActive = state.view === 'browse' || state.view === 'analysis' || state.view === 'trash';
    const chatActive = state.view === 'chat';
    const activePosition = homeActive ? 38 : browseActive ? 62 : 86;
    return `<nav class="bottom-nav" aria-label="主导航" style="--nav-active-position:${activePosition}%">
      <span class="nav-optical-puck" aria-hidden="true"></span>
      <button class="bottom-nav-item exit" data-action="exit-plugin" aria-label="退出容器空间管理">${icon('close')}</button>
      <button class="bottom-nav-item ${homeActive ? 'active' : ''}" data-action="nav-home" aria-label="主页" ${homeActive ? 'aria-current="page"' : ''}>${icon('home')}</button>
      <button class="bottom-nav-item ${browseActive ? 'active' : ''}" data-action="nav-browse" aria-label="浏览" ${browseActive ? 'aria-current="page"' : ''}>${icon('folder')}</button>
      <button class="bottom-nav-item ${chatActive ? 'active' : ''}" data-action="nav-chat" aria-label="AI 对话" ${chatActive ? 'aria-current="page"' : ''}>${icon('chat')}</button>
    </nav>`;
  }

  function openGuide() {
    closeAllOverlays();
    state.guide.open = true;
    state.guide.step = 0;
    state.guide.initial = false;
    render();
    window.scrollTo?.(0, 0);
  }

  function closeGuide() {
    state.guide.open = false;
    state.guide.seen = true;
    state.guide.initial = false;
    cachePrefs(pagePrefs);
    void invoke('ui.guide.set', { seen: true, version: GUIDE_VERSION }).catch(() => undefined);
    render();
  }

  function setGuideStep(step) {
    state.guide.step = Math.max(0, Math.min(GUIDE_STEPS.length - 1, Number(step) || 0));
    render();
    window.scrollTo?.(0, 0);
  }

  function guidePageHtml() {
    const total = GUIDE_STEPS.length;
    const index = Math.max(0, Math.min(total - 1, state.guide.step));
    const step = GUIDE_STEPS[index];
    const progress = Math.round((index + 1) / total * 100);
    const chips = (step.chips || []).map(item => `<span class="guide-chip">${icon(item.icon || 'file')}${esc(item.label)}</span>`).join('');
    const points = step.points.map(point => `<li><span class="guide-point-check">${icon('check')}</span><span>${esc(point)}</span></li>`).join('');
    const dots = GUIDE_STEPS.map((_, i) => `<button class="guide-dot${i === index ? ' active' : ''}" data-action="guide-step" data-guide-step="${i}" aria-label="第 ${i + 1} 步：${esc(GUIDE_STEPS[i].title)}" ${i === index ? 'aria-current="step"' : ''}></button>`).join('');
    const initial = Boolean(state.guide.initial);
    const headerLead = initial
      ? '<span class="guide-header-blank" aria-hidden="true"></span>'
      : `<button class="icon-btn" data-action="guide-close" aria-label="返回">${icon('chevronLeft')}</button>`;
    return `<div class="csm-sheet guide-page" role="region" aria-label="新手引导">
        <header class="subpage-header guide-header">
          ${headerLead}
          <h1>新手引导</h1>
          <span class="guide-step-count">${index + 1} / ${total}</span>
        </header>
        <div class="guide-progress" role="progressbar" aria-label="引导进度" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${index + 1}"><span style="width:${progress}%"></span></div>
        <div class="guide-body">
          <div class="guide-visual">
            <span class="guide-visual-icon">${icon(step.icon || 'info')}</span>
            <span class="guide-kicker">${esc(step.kicker)}</span>
            ${chips ? `<div class="guide-chips">${chips}</div>` : ''}
          </div>
          <h2 class="guide-title">${esc(step.title)}</h2>
          <p class="guide-summary">${esc(step.summary)}</p>
          <ul class="guide-points">${points}</ul>
          ${step.tip ? `<p class="guide-tip">${icon('info')}<span>${esc(step.tip)}</span></p>` : ''}
        </div>
        <div class="guide-footer">
          <div class="guide-dots" role="navigation" aria-label="引导步骤">${dots}</div>
          <div class="guide-actions">
            <button class="mini-btn" data-action="guide-close">${initial ? '跳过引导' : '关闭引导'}</button>
            <button class="btn btn-secondary" data-action="guide-prev" ${index === 0 ? 'disabled' : ''}>${icon('chevronLeft')}上一步</button>
            ${index === total - 1
              ? `<button class="btn btn-primary" data-action="guide-finish">${initial ? '开始使用' : '完成'}${icon('chevronRight')}</button>`
              : `<button class="btn btn-primary" data-action="guide-next">下一步${icon('chevronRight')}</button>`}
          </div>
        </div>
      </div>`;
  }

  function scopeNoticeHtml() {
    return `<div class="scope-notice" role="note">
      <strong>${icon('info')}为什么看不到 AiCode 工作区文件？</strong>
      <p>插件运行在独立容器中，AiCode 工作区（含“添加外部工作区”加入的目录）不会挂载进插件容器，因此无法在插件内扫描或读取。</p>
      <p>如需清理工作区文件，可先在聊天中让 AI 把它们复制到容器内目录（例如 <code>/root</code> 或 <code>/tmp</code>），再回到这里扫描；手机共享存储同样不在扫描范围内。</p>
    </div>`;
  }

  function scanStartPageHtml() {
    const foldedDirectories = 'node_modules、.git、.gradle、.pub-cache、.npm、.cache、.venvs、__pycache__、site-packages、.m2、.cargo、.rustup、.android 等';
    return `<section class="page scan-start-page" aria-label="开始扫描">
      <div class="start-card">
        <div class="start-head">
          <span class="start-icon">${icon('storage')}</span>
          <div>
            <h2 role="status">${state.starting ? `正在启动${state.fastScan ? '快速' : '完整'}扫描…` : '开始扫描容器空间'}</h2>
            <p>扫描只读取文件信息，不会修改或删除文件。</p>
          </div>
        </div>
        <p class="scan-boundary">扫描范围：容器根目录 /（不含 AiCode 工作区和手机共享存储）</p>
        <div class="start-options">
          <button class="start-option quick" data-action="start-quick-scan" ${state.starting ? 'disabled' : ''}>
            <span class="start-option-head"><strong>${icon('refresh')}快速扫描</strong><span class="start-badge">推荐</span></span>
            <span class="start-option-desc">先看空间占用，暂不展开依赖和缓存目录。之后可继续完整扫描。</span>
          </button>
          <button class="start-option" data-action="start-full-scan" ${state.starting ? 'disabled' : ''}>
            <span class="start-option-head"><strong>${icon('folder')}完整扫描</strong></span>
            <span class="start-option-desc">包括依赖、缓存和构建目录。可能需要几分钟，可随时取消。</span>
          </button>
        </div>
        <details class="scan-scope">
          <summary>扫描范围与限制</summary>
          <p>仅扫描容器内可访问的目录，跳过 /proc、/sys、/dev 等虚拟目录。</p>
          <p>快扫保留目录名称，不展开内部文件：${esc(foldedDirectories)}。</p>
          ${scopeNoticeHtml()}
        </details>
        <div class="start-guide-row"><button class="mini-btn" data-action="guide-open" ${state.starting ? 'disabled' : ''}>${icon('info')}查看新手引导</button></div>
      </div>
    </section>`;
  }

  function pageHtml() {
    if (state.view === 'home') {
      return `<section class="page home-page" aria-label="我的文件"><div id="home-content">${homeContentHtml()}</div></section>`;
    }
    if (state.view === 'browse') return browsePageHtml();
    if (state.view === 'chat') return chatPageHtml();
    if (state.view === 'analysis') return analysisPageHtml();
    if (state.view === 'trash') return trashPageHtml();
    return '';
  }

  function categoryFacets() {
    const map = new Map();
    for (const item of state.home.categories || []) map.set(item.key, item);
    return map;
  }

  function storageCardHtml() {
    const home = state.home;
    const status = state.status;
    const progress = status?.progress;
    let usedText = '—';
    let totalHtml = '';
    let badgeHtml = '';
    let freeHtml = '';
    if (progress) {
      usedText = formatBytes(progress.logicalBytes || 0);
      totalHtml = '<span class="storage-total">容器内文件</span>';
      badgeHtml = `<span class="storage-badge">${formatCount(progress.directoryCount || 0)} 个目录</span>`;
      freeHtml = `<span class="storage-free">块占用 ${formatBytes(progress.allocatedBytes || 0)}</span>`;
    } else if (!home.loaded) {
      usedText = '读取中…';
    }

    let foot = '等待扫描容器文件';
    if (status) {
      const p = status.progress;
      const scope = status.rootPath || '/';
      if (status.state === 'running') foot = `正在扫描容器 ${scope} · 已发现 ${formatCount(p.scannedEntries)} 项`;
      else if (status.state === 'cancelled') foot = `已取消 · 容器内已统计 ${formatBytes(p.logicalBytes)} · 可先浏览`;
      else if (status.state === 'failed') foot = `扫描失败 · ${status.error || '未知错误'}`;
      else if (p.errorCount > 0) foot = `扫描范围 ${scope} · 已索引 ${formatCount(p.fileCount)} 个文件 · ${formatCount(p.errorCount)} 项不可读`;
      else foot = `扫描范围 ${scope} · 已索引 ${formatCount(p.fileCount)} 个文件`;
    } else if (home.loaded) {
      foot = '尚未建立容器文件索引';
    }

    return `<section class="storage-card">
      <div class="storage-top">
        <div class="storage-name">${icon('storage')}<span>容器存储</span><span class="version-pill">v${APP_VERSION}</span></div>
        <button class="pill-button" data-action="storage-analysis">存储分析 ${icon('chevronRight')}</button>
      </div>
      <div class="storage-numbers">
        <strong class="storage-used">${usedText}</strong>
        ${totalHtml}
        ${badgeHtml}
        ${freeHtml}
      </div>
      ${storageBarHtml()}
      <div class="storage-foot">${esc(foot)}</div>
    </section>`;
  }

  function storageBarHtml() {
    const total = state.home.counts.totalBytes;
    if (!total) return '<div class="storage-bar" aria-hidden="true"></div>';
    const facets = categoryFacets();
    const parts = QUICK_CATEGORIES.map(({ key, tint, label }) => ({ tint, label, size: facets.get(key)?.size || 0 }));
    parts.push({ label: '其他', tint: 'slate', size: total - parts.reduce((sum, part) => sum + part.size, 0) });
    const bars = parts.map(({ tint, size }) => `<span class="storage-seg tint-${tint}" style="flex:${size} 1 0"></span>`).join('');
    const legend = parts.map(({ label, tint, size }) => {
      const share = 100 * size / total;
      const percent = share > 0 && share < 0.1 ? '&lt;0.1' : decimalFormat.format(share);
      return `<span class="tint-${tint}">${label} <b>${percent}%</b> <small>${formatBytes(size)}</small></span>`;
    }).join('');
    return `<div class="storage-bar" aria-hidden="true">${bars}</div><div class="usage-key" role="group" aria-label="已索引文件大小占比">${legend}</div>`;
  }

  function homeContentHtml() {
    const facets = categoryFacets();
    const hidden = new Set(state.quickHidden);
    const visibleCategories = HOME_SHORTCUTS.filter(item => !hidden.has(item.key));
    const categoryCards = visibleCategories.map(item => {
      if (item.key === 'trash') return `<button class="category-card tint-${item.tint}" data-action="drawer-trash"><span class="category-icon">${icon(item.icon)}</span><span class="category-name">回收站</span><span class="category-count">${icon('chevronRight')}</span></button>`;
      const facet = facets.get(item.key);
      let countText = '—';
      if (state.home.loaded) {
        countText = formatCount(facet?.count || 0);
      }
      return `<button class="category-card tint-${item.tint}" data-action="open-category" data-category="${item.key}" aria-label="${esc(item.label)}，${esc(countText)}">
        <span class="category-icon">${icon(item.icon)}</span>
        <span class="category-name">${esc(item.label)}</span>
        <span class="category-count">${esc(countText)}</span>
      </button>`;
    }).join('');

    const tools = QUICK_TOOLS.map(item => `<button class="quick-tool tint-${item.tint}" data-action="quick-tool" data-tool="${item.key}" aria-label="${esc(item.label)}">${icon(item.icon)}<span>${esc(item.label)}</span></button>`).join('');
    const recent = (state.home.recent || []).map(entry => fileRowHtml(entry)).join('');
    const recentHtml = recent
      ? fileTableHtml(fileHeaderHtml(false), recent)
      : emptyCardHtml(isRunning() ? 'clock' : 'folder', isRunning() ? '正在整理最近文件…' : '还没有最近文件', isRunning() ? '扫描期间会逐步显示，可先进入浏览。' : '完成一次扫描后，这里会列出最近修改的文件。');

    return `${storageCardHtml()}
      <div class="section-head"><h2>快捷分类</h2><button class="text-link" data-action="open-sheet" data-sheet="customize">自定义</button></div>
      ${visibleCategories.length ? `<div class="category-grid">${categoryCards}</div>` : emptyCardHtml('shapes', '快捷分类已全部隐藏', '点击“自定义”可以重新显示。')}
      <div class="quick-tools">${tools}</div>
      <div class="section-head"><h2 class="recent-heading">${icon('clock')}最近文件</h2><button class="text-link" data-action="open-recent">查看全部</button></div>
      ${recentHtml}`;
  }

  function updateHomeDom() {
    const node = document.getElementById('home-content');
    if (node) {
      node.innerHTML = homeContentHtml();
      observeThumbnails();
    }
  }

  function thumbnailAttributes(entry) {
    if (!canManage() || !entry || entry.kind !== 'file') return '';
    const maxBytes = entry.category === 'image' ? THUMB_IMAGE_LIMIT : entry.category === 'video' ? THUMB_VIDEO_LIMIT : 0;
    if (!maxBytes || !entry.size || (entry.size > maxBytes && !canStreamMp4(entry))) return '';
    return ` data-thumb="${esc(entry.path)}" data-thumb-kind="${entry.category}"`;
  }

  function fileHeaderHtml(sortable, sortState = state.browse) {
    const b = sortState || state.browse;
    const allocated = sortable && b.sortBy === 'allocated';
    function column(sortKey, label) {
      const active = sortable && b.sortBy === sortKey;
      const asc = (sortKey === 'name' || sortKey === 'type') !== b.reverse;
      const arrow = active ? (asc ? ' ↑' : ' ↓') : '';
      if (!sortable) return `<span>${label}</span>`;
      return `<button class="column-sort${active ? ' current' : ''}" data-action="sort-column" data-sort="${sortKey}" aria-label="${label}${active ? (asc ? '，升序' : '，降序') : '排序'}">${label}${arrow}</button>`;
    }
    function cell(columnKey) {
      const sortKey = columnKey === 'date' ? 'modified' : columnKey === 'size' && allocated ? 'allocated' : columnKey;
      const label = columnKey === 'name' ? '名称' : columnKey === 'date' ? '修改日期' : columnKey === 'type' ? '类型' : (allocated ? '块占用' : '大小');
      const grip = sortable ? `<span class="col-grip" data-resize-column="${columnKey}" aria-hidden="true"></span>` : '';
      return `<div class="head-cell">${column(sortKey, label)}${grip}</div>`;
    }
    return `<div class="file-table-head">${state.columnOrder.map(cell).join('')}</div>`;
  }

  function fileTableHtml(header, rows, extra = '') {
    return `<div class="file-table-scroll"><div class="file-table-inner">${header}<div class="card-list file-card-list">${rows}</div></div></div>${extra}`;
  }

  function gridStyle() {
    return state.columnOrder.map(key => state.columnWidths ? state.columnWidths[key] : `var(--col-${key})`).join(' ');
  }

  function tableWidthValue(widths) {
    const sum = ['name', 'date', 'type', 'size'].reduce((total, key) => total + (Number.parseFloat(widths[key]) || 0), 0);
    return `${Math.ceil(sum + 82)}px`;
  }

  function activeColumns() {
    return gridStyle();
  }

  function emptyCardHtml(iconName, title, subtitle, actionHtml = '') {
    return `<div class="empty-card">
      <span class="empty-icon">${icon(iconName)}</span>
      <strong>${esc(title)}</strong>
      <span>${esc(subtitle)}</span>
      ${actionHtml}
    </div>`;
  }

  function breadcrumbsHtml(root, target, action, currentLabel) {
    const result = [{ path: root, label: root === '/' ? '容器根目录' : pathLabel(root) }];
    if (root !== target && withinPath(target, root)) {
      const parts = target.slice(root === '/' ? 0 : root.length).split('/').filter(Boolean);
      let current = root;
      for (const part of parts) {
        current = current === '/' ? `/${part}` : `${current}/${part}`;
        result.push({ path: current, label: part });
      }
    }
    return result.map((crumb, index, all) => {
      const current = index === all.length - 1;
      if (current) return `<span class="crumb-current" aria-current="location">${esc(currentLabel || crumb.label)}</span>`;
      return `<button class="crumb" data-action="${action}" data-path="${esc(crumb.path)}">${esc(crumb.label)}</button><span class="crumb-sep">${icon('chevronRight')}</span>`;
    }).join('');
  }

  function browseTitle() {
    if (state.browse.searchOpen || state.browse.mode === 'search') return '全局搜索';
    if (state.browse.mode === 'category') return categoryLabel(state.browse.category);
    if (SCOPES[state.browse.mode]) return SCOPES[state.browse.mode].title;
    return '文件';
  }

  function browsePathRowHtml() {
    const b = state.browse;
    const root = state.status?.rootPath || '/';
    if (b.mode === 'directory') {
      return `<nav id="browse-path-row" class="path-row" aria-label="当前目录">${breadcrumbsHtml(root, b.dirPath, 'browse-goto')}</nav>`;
    }
    const label = b.mode === 'search' ? '搜索容器文件' : `当前范围：${browseTitle()}`;
    return `<div id="browse-path-row" class="path-row"><span class="filter-badge">${icon(SCOPES[b.mode]?.icon || (b.mode === 'search' ? 'search' : 'filter'))}${esc(label)}</span><button class="text-link" data-action="clear-scope">返回目录</button></div>`;
  }

  function updateBrowsePathRow() {
    const node = document.getElementById('browse-path-row');
    if (!node) return false;
    node.innerHTML = browsePathRowHtml();
    return true;
  }

  function browsePageHtml() {
    const b = state.browse;
    const pathRow = browsePathRowHtml();
    const clipboardBar = clipboardBarHtml();
    const searchBar = b.searchOpen ? `<div class="search-bar-row"><div class="search-field">${icon('search')}<input id="browse-search-input" type="search" placeholder="搜索容器内的文件" value="${esc(b.query)}" autocomplete="off" spellcheck="false" enterkeyhint="search"><button class="search-close" data-action="close-search" aria-label="关闭搜索">${icon('close')}</button></div></div>` : '';
    const selectedEntries = selectedBrowseEntries();
    const selectionReady = selectedEntries.length > 0 && canManage() && !selectedEntries.some(entry => entry.protected);
    const selectionBar = state.selection.active ? `<div class="selection-bar" role="region" aria-label="多选操作">
      <span>已选 <strong>${state.selection.paths.length}</strong> 项${!selectionReady && selectedEntries.length ? ' · 含受保护项目' : ''}</span>
      <div class="selection-actions">
        <button class="mini-btn" data-action="selection-copy" ${selectionReady ? '' : 'disabled'}>${icon('copy')}复制</button>
        <button class="mini-btn" data-action="selection-cut" ${selectionReady ? '' : 'disabled'}>${icon('cut')}剪切</button>
        <button class="mini-btn" data-action="selection-move" ${selectionReady ? '' : 'disabled'}>${icon('folder')}移动…</button>
        <button class="mini-btn danger" data-action="selection-trash" ${selectionReady ? '' : 'disabled'}>${icon('trash')}移入回收站</button>
      </div>
    </div>` : '';
    return `<section class="page browse-page" aria-label="${esc(browseTitle())}">
      ${pathRow}
      ${clipboardBar}
      ${selectionBar}
      ${searchBar}
      <div id="browse-results" class="browse-results" aria-busy="${b.loading}">${browseResultsHtml()}</div>
    </section>`;
  }

  function loadingListHtml() {
    return `<div class="loading-list" role="status" aria-label="正在读取文件">
      ${Array.from({ length: 4 }, () => '<div class="file-card skeleton-card"><span class="skeleton-circle"></span><span class="skeleton-lines"><i></i><i></i></span></div>').join('')}
    </div>`;
  }

  function cleanupBarHtml() {
    const b = state.browse;
    if ((b.mode !== 'empty' && b.mode !== 'cache') || b.loading || b.error) return '';
    const cleanup = b.cleanup || { count: b.total || 0, bytes: 0, unknown: 0 };
    const count = cleanup.count || 0;
    if (!count) return '';
    const isCache = b.mode === 'cache';
    const label = isCache ? '缓存目录' : '空目录';
    let summary = `${formatCount(count)} 个${label}`;
    if (isCache) {
      const bytes = cleanup.bytes || 0;
      const unknown = cleanup.unknown || 0;
      summary += ` · ${unknown ? '已统计 ' : ''}${formatBytes(bytes)}${unknown ? `，${formatCount(unknown)} 项快扫未展开` : ''}`;
    }
    const desc = isCache
      ? '先移入各自目录旁的回收站，可恢复；永久删除需到回收站确认'
      : '只把确实为空的目录先移入各自目录旁的回收站，可恢复；含文件的目录会跳过';
    const action = isCache ? 'clean-cache-all' : 'clean-empty-all';
    return `<div class="cleanup-bar" role="region" aria-label="${isCache ? '缓存清理' : '空目录清理'}">
      <span class="cleanup-copy"><strong>${esc(summary)}</strong><small>${esc(desc)}</small></span>
      <div class="cleanup-actions">
        <button class="mini-btn cleanup-ai" data-action="cleanup-ai-analyze" data-scope="${b.mode}" ${!canManage() ? 'disabled' : ''}>${icon('aiNotes')}AI 分析全部</button>
        <button class="btn btn-danger cleanup-run" data-action="${action}" ${!canManage() ? 'disabled' : ''}>${icon(isCache ? 'cache' : 'broom')}全部移入回收站</button>
      </div>
    </div>`;
  }

  function cleanupNoticeHtml() {
    const notice = state.cleanupNotice;
    const scope = state.browse.mode === 'cache' ? 'cache' : state.browse.mode === 'empty' ? 'empty' : '';
    if (!notice || !notice.count || notice.kind !== scope) return '';
    const isCache = notice.kind === 'cache';
    const label = isCache ? '缓存目录' : '空目录';
    const size = isCache && (notice.bytes || notice.unknown)
      ? `，${notice.unknown ? '已统计约 ' : '约 '}${formatBytes(notice.bytes || 0)}${notice.unknown ? `（${formatCount(notice.unknown)} 项快扫未展开）` : ''}`
      : '';
    return `<div class="cleanup-notice" role="status">
      <span class="cleanup-notice-icon">${icon('trash')}</span>
      <span class="cleanup-notice-copy"><strong>已把 ${formatCount(notice.count)} 个${label}移入回收站</strong><small>可在回收站恢复；确认不再需要后到回收站永久删除${esc(size)}。</small></span>
      <button class="mini-btn" data-action="open-trash">去回收站</button>
      <button class="mini-btn cleanup-notice-close" data-action="dismiss-cleanup-notice" aria-label="关闭提示">${icon('close')}</button>
    </div>`;
  }

  function browseResultsHtml() {
    const b = state.browse;
    const notice = cleanupNoticeHtml();
    if (b.mode !== 'category') return `${notice}${cleanupBarHtml()}${browseListHtml()}`;
    const options = new Map(b.types);
    if (b.extension && !options.has(b.extension)) options.set(b.extension, 0);
    const rows = [...options].map(([ext, count]) => `<option value="${esc(ext)}" ${ext === b.extension ? 'selected' : ''}>${esc(ext)} (${formatCount(count)})</option>`).join('');
    return `<div class="category-files"><label class="type-filter">文件类型<select id="category-extension"><option value="">全部类型</option>${rows}</select></label>${notice}${cleanupBarHtml()}${browseListHtml()}</div>`;
  }

  function browseListHtml() {
    const b = state.browse;
    if (b.loading) return loadingListHtml();
    if (b.error) {
      return emptyCardHtml('warning', '无法读取文件列表', b.error, `<button class="btn btn-secondary" data-action="browse-root">返回根目录</button>`);
    }
    if (!b.items.length) {
      if (b.mode === 'category' && b.extension) return emptyCardHtml('filter', `没有 ${b.extension} 文件`, '请选择其他类型或全部类型。');
      if (b.mode === 'search') {
        if (!b.query.trim()) return emptyCardHtml('search', '搜索容器文件', '输入文件名、扩展名或路径片段开始搜索。');
        return emptyCardHtml('search', '没有匹配的文件', `未找到包含“${b.query.trim()}”的项目。`);
      }
      if (isRunning()) {
        return emptyCardHtml('clock', '正在扫描，稍候显示…', '扫描仍在进行，当前目录尚未完成索引。');
      }
      if (b.mode === 'directory' && b.listing === 'folded') {
        return emptyCardHtml('folder', '快速扫描未展开此目录', '这里包含大量依赖、缓存或构建文件。可点击顶部“继续完整扫描”补全，无需重新扫描已完成部分。');
      }
      const messages = {
        empty: ['broom', '没有可清理的空目录', '当前扫描结果中没有未受保护的空目录。'],
        cache: ['cache', '没有可清理的缓存目录', '当前扫描结果中没有识别到缓存目录，或已全部清理。'],
        recent: ['clock', '还没有最近文件', '扫描完成后会列出最近修改的文件。'],
        large: ['trend', '没有可显示的大文件', '当前扫描结果中还没有文件记录。'],
        hidden: ['eyeOff', '没有发现隐藏文件', '当前扫描范围内没有以 . 开头的项目。'],
        category: ['filter', `没有${browseTitle()}文件`, '可以更换分类或重新扫描。'],
        directory: ['folder', '这个目录是空的', '目前没有可显示的文件或文件夹。']
      };
      const [ic, title, subtitle] = messages[b.mode] || ['folder', '暂无文件', '当前范围内没有可显示的项目。'];
      return emptyCardHtml(ic, title, subtitle);
    }
    const rows = b.items.map(item => fileRowHtml(item, b.mode === 'empty' ? 'empty' : b.mode === 'cache' ? 'cache' : '')).join('');
    return fileTableHtml(fileHeaderHtml(true), rows, pagerHtml(b.total, b.offset, b.more, 'browse', b.partial));
  }

  function fileRowHtml(item, cleanupScope = '') {
    const type = cleanupScope === 'empty' ? '空目录' : cleanupScope === 'cache' ? '缓存目录' : entryType(item);
    const allocated = state.view === 'browse' && state.browse.sortBy === 'allocated';
    const location = state.view === 'browse' && state.browse.mode !== 'directory' ? item.parentPath : '';
    const time = formatDate(item.modifiedAt);
    const dateCell = `<span class="file-time">${esc(time)}</span>`;
    const noteText = state.notes.entries[item.path]?.text || '';
    const selecting = state.view === 'browse' && state.selection.active;
    const selected = selecting && state.selection.paths.includes(item.path);
    const selectBox = selecting ? `<span class="select-box${selected ? ' checked' : ''}" aria-hidden="true">${selected ? icon('check') : ''}</span>` : '';
    const cells = {
      name: `<span class="entry-name-cell">
          ${selectBox}
          <span class="entry-icon tint-${entryTint(item)}"${thumbnailAttributes(item)}>${icon(entryIcon(item))}</span>
          <span class="entry-text">
            <bdi class="entry-title">${esc(item.name)}</bdi>
            ${noteText && state.notes.expanded ? `<span class="entry-purpose" title="${esc(noteText)}">${esc(noteText)}</span>` : ''}
            <span class="entry-meta">${esc(type)} · ${esc(formatRecentTime(item.modifiedAt))}${item.folded ? ' · 快速扫描未展开' : ''}${location ? ' · ' + esc(location) : ''}</span>
            ${location ? `<span class="entry-location">${esc(location)}</span>` : ''}
          </span>
        </span>`,
      date: dateCell,
      type: `<span class="file-type">${esc(type)}</span>`,
      size: `<span class="file-size">${esc(entrySize(item, allocated ? 'allocatedBytes' : 'size'))}</span>`
    };
    return `<article class="file-card file-row${selecting ? ' selecting' : ''}${selected ? ' selected' : ''}" data-path="${esc(item.path)}">
      <button class="entry-main" data-action="open-entry" data-path="${esc(item.path)}" title="${esc(item.path)}">
        ${state.columnOrder.map(key => cells[key] || '').join('\n')}
      </button>
      <button class="more-button" data-action="open-entry-more" data-path="${esc(item.path)}" aria-label="更多操作：${esc(item.name)}">${icon('more')}</button>
    </article>`;
  }

  function pagerHtml(total, offset, more, prefix, partial) {
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const current = Math.floor(offset / PAGE_SIZE) + 1;
    const controls = pages > 1
      ? `<div class="pager">
          <button class="pager-btn" data-action="${prefix}-prev" ${offset <= 0 ? 'disabled' : ''}>上一页</button>
          <span class="pager-info">${current} / ${pages}</span>
          <button class="pager-btn" data-action="${prefix}-next" ${!more ? 'disabled' : ''}>下一页</button>
        </div>`
      : '';
    return `<div class="list-footer"><span>${partial ? '部分结果 · ' : ''}共 ${formatCount(total)} 项</span>${controls}</div>`;
  }

  function refreshFileTable(node, html) {
    const box = node.querySelector?.('.file-table-scroll');
    if (!box || !html.includes('class="file-table-scroll"')) {
      node.innerHTML = html;
      return;
    }
    const template = document.createElement('template');
    template.innerHTML = html;
    const next = template.content;
    const oldBar = node.querySelector?.('.cleanup-bar');
    const freshBar = next.querySelector?.('.cleanup-bar');
    const oldNotice = node.querySelector?.('.cleanup-notice');
    const freshNotice = next.querySelector?.('.cleanup-notice');
    if (freshNotice) {
      if (oldNotice) {
        if (oldNotice.outerHTML !== freshNotice.outerHTML) oldNotice.replaceWith?.(freshNotice);
      } else if (oldBar) node.insertBefore?.(freshNotice, oldBar);
      else node.insertBefore?.(freshNotice, box);
    } else oldNotice?.remove?.();
    if (freshBar) {
      if (oldBar) {
        if (oldBar.outerHTML !== freshBar.outerHTML) oldBar.replaceWith?.(freshBar);
      } else node.insertBefore?.(freshBar, box);
    } else oldBar?.remove?.();
    const buttons = box.querySelectorAll('.column-sort');
    next.querySelectorAll('.column-sort').forEach((source, i) => {
      const button = buttons[i];
      if (button.textContent !== source.textContent) button.textContent = source.textContent;
      button.className = source.className;
      button.dataset.sort = source.dataset.sort;
      button.setAttribute('aria-label', source.getAttribute('aria-label'));
    });
    const list = box.querySelector('.file-card-list');
    const rows = next.querySelector('.file-card-list');
    if (list.innerHTML !== rows.innerHTML) list.replaceChildren(...rows.children);
    for (const selector of ['.list-footer', '#category-extension']) {
      const old = node.querySelector(selector), fresh = next.querySelector(selector);
      if (old && fresh && old.innerHTML !== fresh.innerHTML) old.innerHTML = fresh.innerHTML;
    }
  }

  function updateBrowseResults() {
    const node = document.getElementById('browse-results');
    if (!node) return;
    node.setAttribute('aria-busy', String(state.browse.loading));
    refreshFileTable(node, browseResultsHtml());
    observeThumbnails();
  }

  function analysisPageHtml() {
    return `<section class="page analysis-page" aria-label="存储分析">
      <div id="analysis-top">${analysisSummaryHtml()}</div>
      <div class="section-head"><h2>空间分布</h2><span class="map-legend">面积代表文件大小</span></div>
      <div id="analysis-map" class="space-strip">${treemapHtml()}</div>
      <div id="analysis-crumbs" class="analysis-crumbs">${analysisCrumbsHtml()}</div>
      <div id="analysis-results" class="browse-results" aria-busy="${state.analysis.loading}">${analysisResultsHtml()}</div>
    </section>`;
  }

  function analysisSummaryHtml() {
    const p = state.status?.progress;
    const running = isRunning();
    return `<div class="stat-grid">
      <article class="stat-card"><span class="stat-label">${state.status?.incomplete ? '已统计大小' : '文件大小总计'}</span><strong class="stat-value">${formatBytes(p?.logicalBytes || 0)}</strong><span class="stat-sub">按文件内容字节累计</span></article>
      <article class="stat-card"><span class="stat-label">文件与链接</span><strong class="stat-value">${formatCount(p?.fileCount || 0)}</strong><span class="stat-sub">目录 ${formatCount(p?.directoryCount || 0)} 个</span></article>
      <article class="stat-card"><span class="stat-label">块占用估算</span><strong class="stat-value">${formatBytes(p?.allocatedBytes || 0)}</strong><span class="stat-sub">回退估算 ${formatCount(p?.allocationFallbackCount || 0)} 项</span></article>
      <article class="stat-card ${p?.errorCount ? 'warn' : ''}"><span class="stat-label">扫描异常</span><strong class="stat-value">${formatCount(p?.errorCount || 0)}</strong><span class="stat-sub">${running ? '扫描进行中' : state.status?.incomplete ? '结果可能不完整' : '已完成扫描'}</span></article>
    </div>`;
  }

  function analysisCrumbsHtml() {
    const root = state.status?.rootPath || '/';
    const target = state.analysis.path || root;
    const count = state.analysis.total ? ` · ${formatCount(state.analysis.total)} 项` : '';
    return `<div class="path-row">${breadcrumbsHtml(root, target, 'analysis-goto')}<span class="crumb-tail">${esc(count)}</span></div>`;
  }

  function analysisResultsHtml() {
    const a = state.analysis;
    if (a.loading) return loadingListHtml();
    if (a.error) return emptyCardHtml('warning', '无法读取目录', a.error, '<button class="btn btn-secondary" data-action="analysis-root">返回扫描根目录</button>');
    if (!a.items.length) {
      if (isRunning()) return emptyCardHtml('clock', '正在扫描，稍候显示…', '当前目录还没有被索引到。');
      return emptyCardHtml('folder', '目录为空', '当前目录中没有可显示的项目。');
    }
    const rows = a.items.map(item => fileRowHtml(item)).join('');
    return fileTableHtml(fileHeaderHtml(false), rows, pagerHtml(a.total, a.offset, a.more, 'analysis', state.status?.state !== 'completed'));
  }

  function updateAnalysisDom() {
    if (state.view !== 'analysis') return;
    const top = document.getElementById('analysis-top');
    if (top) top.innerHTML = analysisSummaryHtml();
    const map = document.getElementById('analysis-map');
    if (map) map.innerHTML = treemapHtml();
    const crumbs = document.getElementById('analysis-crumbs');
    if (crumbs) crumbs.innerHTML = analysisCrumbsHtml();
    const results = document.getElementById('analysis-results');
    if (results) {
      results.setAttribute('aria-busy', String(state.analysis.loading));
      refreshFileTable(results, analysisResultsHtml());
      observeThumbnails();
    }
  }

  function splitMap(items, w, h, x = 0, y = 0) {
    if (items.length < 2) return items.map(item => ({ ...item, x, y, w, h }));
    const total = items.reduce((sum, item) => sum + item.weight, 0);
    let i = 1, sum = items[0].weight;
    while (i < items.length - 1 && 2 * sum + items[i].weight < total) sum += items[i++].weight;
    const first = items.slice(0, i), rest = items.slice(i);
    if (w >= h) {
      const cut = w * sum / total;
      return splitMap(first, cut, h, x, y).concat(splitMap(rest, w - cut, h, x + cut, y));
    }
    const cut = h * sum / total;
    return splitMap(first, w, cut, x, y).concat(splitMap(rest, w, h - cut, x, y + cut));
  }

  function layoutCells(entries, otherCount, otherBytes) {
    const candidates = entries.filter(entry => entry.size > 0).map(entry => ({
      key: entry.path, name: entry.name, size: entry.size, category: entry.category,
      purpose: entry.purpose, entry, other: false, weight: entry.size
    }));
    if (otherCount && otherBytes > 0) candidates.push({
      key: 'other-items', name: `${formatCount(otherCount)} 个其他项目`, size: otherBytes,
      category: 'other', purpose: '已计入空间总量。', entry: null, other: true, weight: otherBytes
    });
    candidates.sort((left, right) => right.weight - left.weight);
    const total = candidates.reduce((sum, item) => sum + item.weight, 0) || 1;
    return splitMap(candidates, 100, 70).map(cell => ({ ...cell, share: cell.weight / total }));
  }

  function treemapHtml() {
    const overview = state.analysis.overview || { items: [], otherCount: 0, otherBytes: 0, otherAllocatedBytes: 0 };
    const cells = layoutCells(overview.items, overview.otherCount, overview.otherBytes);
    if (!cells.length) {
      const message = isRunning() ? '正在统计目录大小…' : state.status?.state === 'cancelled' ? '未统计到占用数据' : '暂无可显示的占用';
      return `<div class="map-empty">${iconsSafe('folder')}<strong>${message}</strong><span>${isRunning() ? '下方列表会随扫描更新' : '尝试重新扫描后查看'}</span></div>`;
    }
    const palette = ['#a4b9ff', '#a2e7f0', '#ffd3a6', '#b9e4b2', '#f8b6c4', '#dfbdec'];
    const body = cells.map((cell, index) => {
      const label = `${cell.name} · ${formatBytes(cell.size)} · ${decimalFormat.format(cell.share * 100)}%`;
      const pathAttr = cell.entry ? `data-action="open-entry" data-path="${esc(cell.entry.path)}"` : '';
      const parts = (cell.entry?.parts || []).map(weight => ({ weight })).sort((a, b) => b.weight - a.weight);
      const grid = parts.length > 1 ? splitMap(parts, cell.w, cell.h).map(p =>
        `<i style="left:${100*p.x/cell.w}%;top:${100*p.y/cell.h}%;width:${100*p.w/cell.w}%;height:${100*p.h/cell.h}%"></i>`).join('') : '';
      const tag = cell.other ? 'div' : 'button';
      return `<${tag} class="treemap-cell" style="left:${cell.x}%;top:${cell.y/70*100}%;width:${cell.w}%;height:${cell.h/70*100}%;--tile:${palette[index % palette.length]}" ${pathAttr} aria-label="${esc(label)}" title="${esc(label)}">
        <span class="tile-grid" aria-hidden="true">${grid}</span>
        <span class="tile-copy"><bdi>${esc(cell.name)}</bdi><small>${esc(formatBytes(cell.size))}</small></span>
      </${tag}>`;
    }).join('');
    const note = overview.otherCount ? `<p class="map-footnote">图中已合并 ${formatCount(overview.otherCount)} 个较小项目；完整项目仍在下方列表中。</p>` : '';
    return `<div class="treemap-frame"><div class="treemap" role="group" aria-label="当前目录文件大小分布">${body}</div></div>${note}`;
  }

  function iconsSafe(name) {
    return icon(name);
  }

  function trashPageHtml() {
    const t = state.trash;
    let body;
    if (!canManage()) {
      if (isRunning() || state.starting) {
        body = emptyCardHtml('clock', '扫描进行中', '完成扫描后可以查看并恢复回收站项目。');
      } else {
        body = emptyCardHtml('trash', '需要先完成一次扫描', '回收站依附于当前扫描索引。', '<button class="btn btn-primary" data-action="rescan-top">开始扫描</button>');
      }
    } else if (t.loading && !t.loaded) {
      body = loadingListHtml();
    } else if (t.error) {
      body = emptyCardHtml('warning', '无法读取回收站', t.error, '<button class="btn btn-secondary" data-action="refresh-trash">重试</button>');
    } else if (!t.items.length) {
      body = emptyCardHtml('trash', '回收站为空', '移入回收站的项目会保留在原目录旁，并在这里显示。');
    } else {
      const rows = sortTrashItems(t.items).map(item => trashRowHtml(item)).join('');
      body = `${trashSelectionBarHtml()}${fileTableHtml(fileHeaderHtml(true, state.trash), rows, `<div class="list-footer"><span>共 ${formatCount(t.items.length)} 项</span></div>`)}`;
    }
    return `<section class="page trash-page" aria-label="回收站">
      <p class="page-intro">${icon('info')}恢复会还原到原目录；永久删除不可恢复。点“更多”或长按项目可恢复、永久删除或进入多选。</p>
      ${body}
    </section>`;
  }

  const SETTINGS_SECTIONS = [
    { key: 'appearance', label: '外观', icon: 'sun', desc: '浅色模式与浮光主题' },
    { key: 'scan', label: '扫描', icon: 'refresh', desc: '扫描范围与快速扫描' },
    { key: 'files', label: '文件列表', icon: 'grid', desc: '快捷分类、列顺序与说明显示' },
    { key: 'ai', label: 'AI 分析与说明', icon: 'aiNotes', desc: '模型、自动补充与说明记录' },
    { key: 'help', label: '帮助与关于', icon: 'info', desc: '新手引导、范围说明与版本' }
  ];
  const OPTICAL_THEME_LABELS = { rose: '玫瑰', iris: '鸢尾', ice: '冰川', amber: '琥珀' };
  const COLUMN_ORDER_LABELS = { name: '名称', date: '修改日期', type: '类型', size: '大小' };

  function scanStateLabel() {
    if (isRunning()) return '正在扫描';
    if (state.status?.state === 'completed') return '已完成';
    if (state.status?.state === 'cancelled') return '已取消';
    if (state.status?.state === 'failed') return '扫描失败';
    return '未扫描';
  }

  function settingsSectionSummary(key) {
    if (key === 'appearance') return `${state.theme === 'light' ? '浅色' : '深色'}模式 · ${OPTICAL_THEME_LABELS[state.opticalTheme] || '冰川'}主题`;
    if (key === 'scan') return `${scanStateLabel()} · ${state.fastScan ? '快速扫描' : '完整扫描'}`;
    if (key === 'files') return `列顺序 ${state.columnOrder.map(item => COLUMN_ORDER_LABELS[item] || item).join(' → ')}`;
    if (key === 'ai') {
      const auto = state.notes.auto ? '自动补充已开启' : '自动补充已关闭';
      return state.ai.ready ? `${auto} · ${state.ai.models.length} 个模型可用` : auto;
    }
    return `新手引导 · 关于 · v${APP_VERSION}`;
  }

  function settingsFoldHtml(title, body, meta = '') {
    return `<details class="settings-fold">
      <summary>${icon('chevronRight')}<span>${esc(title)}</span>${meta ? `<small>${esc(meta)}</small>` : ''}</summary>
      <div class="settings-fold-body">${body}</div>
    </details>`;
  }

  function settingsHomeHtml() {
    const cards = SETTINGS_SECTIONS.map(section => `<button class="settings-home-card" data-action="open-settings-section" data-section="${section.key}">
      <span class="settings-home-icon">${icon(section.icon)}</span>
      <span class="settings-home-copy"><strong>${esc(section.label)}</strong><small>${esc(settingsSectionSummary(section.key))}</small></span>
      <span class="settings-home-chevron">${icon('chevronRight')}</span>
    </button>`).join('');
    return `<div class="csm-sheet settings-home" role="region" aria-label="设置">
      ${sheetHead('设置', 'settings')}
      <div class="csm-sheet-body">
        <p class="csm-sheet-hint">按分类进入设置，下方保留当前状态摘要。</p>
        <div class="settings-home-list">${cards}</div>
        ${settingsFoldHtml('数据与隐私', `<p class="csm-sheet-hint">扫描只读取容器内文件元数据。AiCode 工作区（含外部工作区）和手机共享存储无法在插件内扫描或读取；扫描完成后，列表会在本地为可见的图片和视频生成缩略图。系统和插件目录受保护，可查看文件内容，但不能修改。</p>`, `v${APP_VERSION}`)}
      </div>
    </div>`;
  }

  function settingsSectionHtml(section) {
    if (section === 'appearance') {
      return `<div class="csm-sheet" role="region" aria-label="外观设置">
        ${sheetHead('外观', 'sun')}
        <div class="csm-sheet-body">
          <div class="setting-row">
            <span class="setting-info"><strong>浅色模式</strong><small>切换亮色或暗色界面；浅色模式不加载动态极光背景，深色模式显示极光与星空。</small></span>
            <button class="switch ${state.theme === 'light' ? 'on' : ''}" data-action="toggle-theme" role="switch" aria-checked="${state.theme === 'light'}" aria-label="浅色模式"><span class="switch-knob"></span></button>
          </div>
          <div class="optical-theme-row">
            <span class="optical-theme-copy"><strong>浮光主题</strong><small>玫瑰、鸢尾、冰川、琥珀四套光色，同步卡片背光与深色极光背景（默认冰川）</small></span>
            <div class="optical-theme-picker" role="group" aria-label="浮光主题">
              ${['rose', 'iris', 'ice', 'amber'].map(key => `<button class="optical-theme-button ${key}" data-action="set-optical-theme" data-theme="${key}" aria-label="${OPTICAL_THEME_LABELS[key]}" title="${OPTICAL_THEME_LABELS[key]}" aria-pressed="${state.opticalTheme === key}"></button>`).join('')}
            </div>
          </div>
          ${settingsFoldHtml('主题说明', `<p class="csm-sheet-hint">四套光色会同步卡片底缘背光、选中态图标与底部导航亮片。深色模式加载动态极光与星空背景，浅色模式不加载动态背景。</p>`)}
        </div>
      </div>`;
    }
    if (section === 'scan') {
      return `<div class="csm-sheet" role="region" aria-label="扫描设置">
        ${sheetHead('扫描', 'refresh')}
        <div class="csm-sheet-body">
          <div class="setting-row">
            <span class="setting-info"><strong>扫描范围</strong><small>${esc(state.status?.rootPath || '/')} · ${esc(scanStateLabel())}</small></span>
            <button class="mini-btn" data-action="rescan-top">重新扫描</button>
          </div>
          <div class="setting-row">
            <span class="setting-info"><strong>快速扫描</strong><small>跳过依赖、缓存和构建目录的内容，下次扫描生效。</small></span>
            <button class="switch ${state.fastScan ? 'on' : ''}" data-action="toggle-fast-scan" role="switch" aria-checked="${state.fastScan}" aria-label="快速扫描"><span class="switch-knob"></span></button>
          </div>
          ${settingsFoldHtml('扫描范围与限制', `<p class="csm-sheet-hint">仅扫描容器内可访问的目录，跳过 /proc、/sys、/dev 等虚拟目录，不跟随符号链接。</p><p class="csm-sheet-hint">快速扫描会折叠 node_modules、.git、.gradle、.pub-cache、.cache、.venvs、__pycache__、site-packages 等依赖与缓存目录，之后可继续完整扫描补全。</p>${scopeNoticeHtml()}`)}
        </div>
      </div>`;
    }
    if (section === 'files') {
      const orderMeta = state.columnOrder.map(key => COLUMN_ORDER_LABELS[key] || key).join(' → ');
      const orderRows = state.columnOrder.map((key, index) => `<div class="column-order-item"><span class="column-order-index">${index + 1}</span><span class="column-order-name">${esc(COLUMN_ORDER_LABELS[key] || key)}</span><button class="mini-btn" data-action="column-order-up" data-column="${key}" ${index === 0 ? 'disabled' : ''} aria-label="上移${esc(COLUMN_ORDER_LABELS[key] || key)}">${icon('arrowUp')}</button><button class="mini-btn" data-action="column-order-down" data-column="${key}" ${index === state.columnOrder.length - 1 ? 'disabled' : ''} aria-label="下移${esc(COLUMN_ORDER_LABELS[key] || key)}">${icon('chevronDown')}</button></div>`).join('');
      return `<div class="csm-sheet" role="region" aria-label="文件列表设置">
        ${sheetHead('文件列表', 'grid')}
        <div class="csm-sheet-body">
          <div class="setting-row">
            <span class="setting-info"><strong>快捷分类</strong><small>主页显示 ${HOME_SHORTCUTS.length - state.quickHidden.length} 项，已隐藏 ${state.quickHidden.length} 项</small></span>
            <button class="mini-btn" data-action="open-sheet" data-sheet="customize">自定义</button>
          </div>
          <div class="setting-row">
            <span class="setting-info"><strong>展开显示 AI 说明</strong><small>在文件名下方显示完整说明。</small></span>
            <button class="switch ${state.notes.expanded ? 'on' : ''}" data-action="toggle-notes-expanded" role="switch" aria-checked="${state.notes.expanded}" aria-label="展开显示 AI 说明"><span class="switch-knob"></span></button>
          </div>
          ${settingsFoldHtml('分栏顺序', `<p class="csm-sheet-hint">用上下箭头调整列顺序，也可在列表表头拖动调整列宽。</p><div class="column-order-list">${orderRows}</div><button class="btn btn-secondary full-width" data-action="reset-column-order">恢复默认</button>`, orderMeta)}
        </div>
      </div>`;
    }
    if (section === 'ai') {
      const notesCount = Object.keys(state.notes.entries || {}).length;
      const noteToolbar = `<div class="chat-toolbar">${state.notes.generating ? `<button class="mini-btn danger" data-action="stop-ai-notes" ${state.notes.stopRequested ? 'disabled' : ''}>${state.notes.stopRequested ? '停止中…' : '停止生成'}</button>` : `<button class="mini-btn" data-action="generate-ai-notes" ${state.notes.loading ? 'disabled' : ''}>生成当前列表说明</button>`}<button class="mini-btn" data-action="load-ai-notes" ${state.notes.loading ? 'disabled' : ''}>${state.notes.loading ? '刷新中…' : '刷新说明'}</button></div>`;
      return `<div class="csm-sheet" role="region" aria-label="AI 分析与说明设置">
        ${sheetHead('AI 分析与说明', 'aiNotes')}
        <div class="csm-sheet-body">
          <div class="setting-row">
            <span class="setting-info"><strong>AI 只读分析</strong><small>${state.ai.ready ? `${esc(state.ai.providers.length)} 个供应商，${esc(state.ai.models.length)} 个模型可用` : state.ai.error || '仅给出用途与删除风险建议，不执行文件操作'}</small></span>
            <button class="mini-btn" data-action="load-ai-settings">${state.ai.loading ? '读取中…' : '读取供应商'}</button>
          </div>
          ${state.ai.ready ? `<div class="ai-settings"><label class="form-field"><span>供应商</span><select id="ai-provider">${state.ai.providers.map(item => `<option value="${esc(item.id)}" ${item.id === state.ai.providerId ? 'selected' : ''}>${esc(item.name || item.id)}</option>`).join('')}</select></label><label class="form-field"><span>模型</span><select id="ai-model">${state.ai.models.map(item => `<option value="${esc(item.id || item.name)}" ${(item.id || item.name) === state.ai.model ? 'selected' : ''}>${esc(item.name || item.id)}</option>`).join('')}</select></label><p class="csm-sheet-hint">AI 只分析当前文件或文件夹的元数据和受限文本预览，不会删除、移动、重命名或执行任何命令。</p></div>` : ''}
          <div class="setting-row">
            <span class="setting-info"><strong>AI 自动补充说明</strong><small>浏览时只为缺少说明的文件和文件夹生成说明。</small></span>
            <button class="switch ${state.notes.auto ? 'on' : ''}" data-action="toggle-ai-notes-auto" role="switch" aria-checked="${state.notes.auto}" aria-label="AI 自动补充说明"><span class="switch-knob"></span></button>
          </div>
          ${settingsFoldHtml('说明记录与生成', `<p class="csm-sheet-hint">这里仅补充缺失的说明。顶部的文档星光按钮会覆盖当前页已有说明。</p>${noteToolbar}<p class="csm-sheet-hint">保存位置：<code class="notes-path">${esc(state.notes.file || '正在读取说明文件…')}</code></p>${state.notes.error ? `<p class="chat-error">${esc(state.notes.error)}</p>` : ''}${state.notes.status && !state.notes.error ? `<p class="csm-sheet-hint">${esc(state.notes.status)}</p>` : ''}`, `已保存 ${notesCount} 条`)}
        </div>
      </div>`;
    }
    if (section === 'help') {
      return `<div class="csm-sheet" role="region" aria-label="帮助与关于">
        ${sheetHead('帮助与关于', 'info')}
        <div class="csm-sheet-body">
          <div class="setting-row">
            <span class="setting-info"><strong>新手引导</strong><small>按 13 步了解扫描、浏览、查看与清理。</small></span>
            <button class="mini-btn" data-action="guide-open">查看</button>
          </div>
          <div class="setting-row">
            <span class="setting-info"><strong>关于容器空间管理</strong><small>v${APP_VERSION} · 使用范围与已知限制</small></span>
            <button class="mini-btn" data-action="open-sheet" data-sheet="about">查看</button>
          </div>
          ${settingsFoldHtml('使用边界与说明', `<p class="csm-sheet-hint">扫描只读取容器内文件元数据。AiCode 工作区（含外部工作区）和手机共享存储无法在插件内扫描或读取；扫描完成后，列表会在本地为可见的图片和视频生成缩略图。系统和插件目录受保护，可查看文件内容，但不能修改。</p>`)}
        </div>
      </div>`;
    }
    return '';
  }

  function sheetHead(title, iconName) {
    return `<header class="subpage-header"><button class="icon-btn" data-action="close-sheet" aria-label="返回">${icon('chevronLeft')}</button><h1>${esc(title)}</h1>${icon(iconName)}</header>`;
  }

  function sheetHtml() {
    if (!state.sheet) return '';
    const type = state.sheet.type;
    if (type === 'trash-menu') {
      const item = findTrashItem(state.sheet.id || '');
      if (!item) return '';
      const entry = trashEntryOf(item);
      return `<div class="csm-sheet context-menu" role="menu" aria-label="${esc(item.name)} 回收站操作">
          ${sheetHead(item.name, item.kind === 'directory' ? 'folder' : 'file')}
          <div class="csm-sheet-body context-menu-list">
            <p class="csm-sheet-hint trash-menu-hint">原位置：<code>${esc(item.originalPath)}</code><br>${esc(entryType(entry))} · ${esc(formatBytes(item.size))} · 删除于 ${esc(formatRecentTime(item.deletedAt))}</p>
            <div class="context-menu-divider"></div>
            <button class="context-menu-item" role="menuitem" data-action="restore" data-id="${esc(item.id)}">${icon('restore')}<span>恢复到原位置</span></button>
            <button class="context-menu-item danger" role="menuitem" data-action="purge" data-id="${esc(item.id)}">${icon('trash')}<span>永久删除</span></button>
            <div class="context-menu-divider"></div>
            <button class="context-menu-item" role="menuitem" data-action="trash-start-select" data-id="${esc(item.id)}">${icon('check')}<span>多选</span></button>
          </div>
        </div>`;
    }
    if (type === 'entry-menu') {
      const entry = findEntry(state.sheet.path || '');
      if (!entry) return '';
      const readOnly = !canManage() || entry.protected;
      const isBrowse = state.view === 'browse';
      return `<div class="csm-sheet context-menu" role="menu" aria-label="${esc(entry.name)} 操作菜单">
          ${sheetHead(entry.name, entry.kind === 'directory' ? 'folder' : 'file')}
          <div class="csm-sheet-body context-menu-list">
            <button class="context-menu-item" role="menuitem" data-action="entry-menu-open" data-path="${esc(entry.path)}">${icon(entry.kind === 'directory' ? 'folder' : 'file')}<span>${entry.kind === 'directory' ? '打开文件夹' : '打开'}</span></button>
            <button class="context-menu-item" role="menuitem" data-action="entry-menu-details" data-path="${esc(entry.path)}">${icon('info')}<span>详情</span></button>
            <div class="context-menu-divider"></div>
            <button class="context-menu-item" role="menuitem" data-action="entry-menu-rename" data-path="${esc(entry.path)}" ${readOnly ? 'disabled' : ''}>${icon('doc')}<span>重命名</span></button>
            <button class="context-menu-item" role="menuitem" data-action="entry-menu-move" data-path="${esc(entry.path)}" ${readOnly ? 'disabled' : ''}>${icon('folder')}<span>移动到…</span></button>
            <button class="context-menu-item" role="menuitem" data-action="entry-menu-copy" data-path="${esc(entry.path)}" ${readOnly ? 'disabled' : ''}>${icon('copy')}<span>复制</span></button>
            <button class="context-menu-item" role="menuitem" data-action="entry-menu-cut" data-path="${esc(entry.path)}" ${readOnly ? 'disabled' : ''}>${icon('cut')}<span>剪切</span></button>
            <button class="context-menu-item danger" role="menuitem" data-action="entry-menu-trash" data-path="${esc(entry.path)}" ${readOnly ? 'disabled' : ''}>${icon('trash')}<span>移入回收站</span></button>
            ${isBrowse ? `<div class="context-menu-divider"></div><button class="context-menu-item" role="menuitem" data-action="entry-menu-select" data-path="${esc(entry.path)}">${icon('check')}<span>多选</span></button>` : ''}
          </div>
        </div>`;
    }
    if (type === 'sort') {
      const sorts = [
        { key: 'name', label: '按名称', desc: 'A → Z' },
        { key: 'size', label: '按大小', desc: '从大到小' },
        { key: 'allocated', label: '按块占用', desc: '从大到小' },
        { key: 'modified', label: '按修改时间', desc: '从新到旧' }
      ];
      const sortRows = sorts.map(item => `<button class="option-row ${state.browse.sortBy === item.key ? 'active' : ''}" data-action="set-sort" data-sort="${item.key}">
        <span class="option-main"><strong>${item.label}</strong><span class="option-desc">${item.desc}</span></span>
        ${state.browse.sortBy === item.key ? icon('check') : ''}
      </button>`).join('');
      const chips = [{ key: '', label: '当前目录' }, ...QUICK_CATEGORIES.map(item => ({ key: item.key, label: item.label }))]
        .map(item => `<button class="chip ${(item.key === '' && state.browse.mode === 'directory') || (item.key !== '' && state.browse.mode === 'category' && state.browse.category === item.key) ? 'active' : ''}" data-action="filter-category" data-category="${item.key}">${esc(item.label)}</button>`).join('');
      return `<div class="csm-sheet" role="region" aria-label="筛选与排序">
          ${sheetHead('筛选与排序', 'filter')}
          <div class="csm-sheet-body">
            <h3 class="subsection-title">排序方式</h3>
            <div class="option-list">${sortRows}</div>
            <h3 class="subsection-title">按类型筛选</h3>
            <p class="csm-sheet-hint">“当前目录”只显示当前位置；选择分类会在整个扫描范围内查找。</p>
            <div class="chip-grid">${chips}</div>
          </div>
        </div>`;
    }
    if (type === 'location') {
      const locations = state.locations.map(location => `<button class="option-row ${state.view === 'browse' && state.browse.mode === 'directory' && state.browse.dirPath === location.path ? 'active' : ''}" data-action="choose-location" data-path="${esc(location.path)}">
        <span class="location-icon">${icon(location.icon || 'folder')}</span>
        <span class="option-main"><strong>${esc(location.label)}</strong><span class="option-desc">${esc(location.hint || location.path)}</span></span>
        ${state.view === 'browse' && state.browse.mode === 'directory' && state.browse.dirPath === location.path ? icon('check') : ''}
      </button>`).join('');
      const root = state.status?.rootPath || '/';
      return `<div class="csm-sheet" role="region" aria-label="选择存储位置">
          ${sheetHead('选择位置', 'storage')}
          <div class="csm-sheet-body">
            <p class="csm-sheet-hint">当前扫描范围：<code>${esc(root)}</code></p>
            <p class="csm-sheet-hint">插件只能扫描容器内目录。AiCode 工作区（含外部工作区）没有挂载进插件容器，手机共享存储也不在可访问范围内，因此无法在这里选择或扫描。</p>
            <div class="option-list">${locations}</div>
          </div>
        </div>`;
    }
    if (type === 'create') {
      const parentPath = createParentPath();
      const rootBlocked = parentPath === '/';
      return `<div class="csm-sheet" role="region" aria-label="新建">
          ${sheetHead('新建', 'plus')}
          <div class="csm-sheet-body">
            <p class="csm-sheet-hint">创建位置：<code>${esc(parentPath)}</code></p>
            ${rootBlocked ? '<p class="inline-warning">根目录受保护，请先进入要创建项目的子目录。</p>' : ''}
            <div class="create-options">
              <button class="create-option tint-blue" data-action="create-type" data-kind="folder" ${rootBlocked || !canManage() ? 'disabled' : ''}>
                <span class="create-option-icon">${icon('folder')}</span><span><strong>新建文件夹</strong><small>创建一个空目录</small></span>${icon('chevronRight')}
              </button>
              <button class="create-option tint-purple" data-action="create-type" data-kind="file" ${rootBlocked || !canManage() ? 'disabled' : ''}>
                <span class="create-option-icon">${icon('doc')}</span><span><strong>新建文本文件</strong><small>创建一个空白文本文件</small></span>${icon('chevronRight')}
              </button>
            </div>
            ${!canManage() ? '<p class="inline-warning">完成扫描后才能新建项目。</p>' : ''}
          </div>
        </div>`;
    }
    if (type === 'customize') {
      const hidden = new Set(state.quickHidden);
      const rows = HOME_SHORTCUTS.map(item => `<button class="check-row ${hidden.has(item.key) ? '' : 'checked'}" data-action="toggle-quick-category" data-category="${item.key}" role="checkbox" aria-checked="${!hidden.has(item.key)}">
        <span class="mini-tint tint-${item.tint}">${icon(item.icon)}</span>
        <span class="option-main"><strong>${esc(item.label)}</strong></span>
        <span class="check-box">${hidden.has(item.key) ? '' : icon('check')}</span>
      </button>`).join('');
      return `<div class="csm-sheet" role="region" aria-label="自定义快捷分类">
          ${sheetHead('自定义快捷分类', 'shapes')}
          <div class="csm-sheet-body">
            <p class="csm-sheet-hint">选择要在主页显示的快捷分类。</p>
            <div class="check-list">${rows}</div>
            <button class="btn btn-secondary full-width" data-action="reset-quick-categories">恢复默认显示</button>
          </div>
        </div>`;
    }
    if (type === 'settings') {
      const section = state.sheet.section || '';
      return (section && settingsSectionHtml(section)) || settingsHomeHtml();
    }
    if (type === 'about') {
      return `<div class="csm-sheet" role="region" aria-label="关于容器空间管理">
          ${sheetHead('关于', 'info')}
          <div class="csm-sheet-body">
            <div class="about-hero">
              <div class="app-icon large">${icon('folder')}</div>
              <div><strong>容器空间管理</strong><span>v${APP_VERSION}</span></div>
            </div>
            <p class="about-text">仅检索 AiCode 容器文件系统。插件运行在容器内，无法扫描或读取 AiCode 工作区（含外部工作区）和手机共享存储。</p>
            <ul class="about-list">
              <li>递归扫描容器可访问目录，不跟随符号链接</li>
              <li>不跨文件系统挂载点，不含未挂载进容器的 AiCode 工作区与手机共享存储</li>
              <li>边扫描边展示文件、分类与目录占用</li>
              <li>图片、视频、音频、文档、压缩包、安装包可点开查看</li>
              <li>支持新建、重命名、移动、回收站与恢复</li>
              <li>所有文件操作重新校验当前扫描范围</li>
            </ul>
            <button class="btn btn-secondary full-width" data-action="guide-open">${icon('info')}查看新手引导</button>
            <p class="csm-sheet-hint">如需清理工作区文件，可在聊天中让 AI 复制到容器内目录（如 <code>/root</code>）后再扫描。仅面向本地 AiCode 容器环境，不支持 SSH 远程环境。</p>
          </div>
        </div>`;
    }
    return '';
  }

  function viewerTypeFor(entry) {
    if (!entry || entry.kind !== 'file') return '';
    const extension = (entry.name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
    const detected = MIME_BY_EXTENSION[extension]?.split('/')[0];
    const fallback = detected === 'image' || detected === 'video' || detected === 'audio' ? detected : '';
    if (['image', 'video', 'audio'].includes(entry.category)) return entry.category;
    if (entry.category === 'archive' || entry.category === 'package') return entry.category;
    if (/\.pdf$/i.test(entry.name)) return 'pdf';
    if (/\.(?:zip|zipx|rar|7z|cb7|cbr|tar|tgz|gz|gzip|bz|bz2|tbz|tbz2|xz|txz|zst|zstd|lzma|tlz|br|lz|lz4|arc|ar|cpio|aar|whl|kmz|cbz|nupkg|pk3|ipa|xpi|crx|vsix|aab)$/i.test(entry.name)) return 'archive';
    if (/\.apk$/i.test(entry.name)) return 'package';
    return fallback || 'document';
  }

  function viewerActionLabel(kind) {
    return {
      image: '查看图片', video: '播放视频', audio: '播放音频', document: '查看文档',
      archive: '展开压缩包', package: '查看安装包内容', pdf: '阅读 PDF'
    }[kind] || '查看内容';
  }

  function mimeForEntry(entry, viewType) {
    const extension = (entry.name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
    if (MIME_BY_EXTENSION[extension]) return MIME_BY_EXTENSION[extension];
    return 'application/octet-stream';
  }

  function canStreamMp4(entry) {
    return viewerTypeFor(entry) === 'video' && /\.(mp4|m4v)$/i.test(entry.name) && Boolean(window.CsmMp4 && window.MediaSource);
  }

  let disposeReader = null;
  function unmountReader() {
    const cleanup = disposeReader;
    disposeReader = null;
    cleanup?.();
  }

  function mountReader() {
    if (subpage() !== 'detail' || !canManage()) return;
    const v = state.viewer;
    if (v.status !== 'ready') return;
    const slot = document.getElementById('viewer-slot');
    if (!slot?.querySelector) return;
    const entry = state.selected;
    const valid = () => state.viewer === v && slot.isConnected && state.status?.jobId === v.jobId;
    const read = chunkReader(entry, valid);
    const onError = error => {
      if (!valid()) return;
      const archiveImage = v.archiveEntry?.kind === 'image';
      if (v.blob && !v.dataUrlTried && (['image', 'video', 'audio'].includes(v.type) || archiveImage)) {
        v.dataUrlTried = true;
        void blobDataUrl(v.blob).then(url => {
          if (!valid()) return;
          if (archiveImage) v.archiveEntry = { ...v.archiveEntry, imageFallback: true, url };
          else { v.imageFallback = true; v.url = url; }
          updateViewerDom();
        }).catch(() => onViewerError(error));
        return;
      }
      onViewerError(error);
    };
    const onViewerError = error => {
      if (!valid()) return;
      const reason = error?.message || '当前设备不支持此编码，或文件已损坏。';
      if (v.type === 'pdf') { void loadViewer('document', 0, `无法绘制 PDF：${reason} 已尝试提取文字。`); return; }
      if (v.archiveEntry) {
        v.archiveEntry = { name: v.archiveEntry.name, supported: false, message: reason };
      } else {
        v.status = 'error';
        v.error = reason;
      }
      updateViewerDom();
    };
    if (v.type === 'pdf') {
      if (!window.CsmPdf) { onError(new Error('阅读器未加载。')); return; }
      disposeReader = window.CsmPdf.open({ root: slot, size: entry.size, read, onError, pageNumber: v.page, onPage: n => { v.page = n; } });
      return;
    }
    const imageCanvas = slot.querySelector('canvas.viewer-image-canvas');
    if ((v.type === 'image' || v.archiveEntry?.kind === 'image') && imageCanvas) {
      const blob = v.blob || (v.archiveEntry?.base64
        ? new Blob([bytesFromBase64(v.archiveEntry.base64)], { type: v.archiveEntry.mime || 'image/*' })
        : null);
      if (v.archiveEntry?.kind === 'image' && blob) v.blob = blob;
      if (!blob || typeof globalThis.createImageBitmap !== 'function') {
        onError(new Error('当前 WebView 不支持图片解码。'));
        return;
      }
      let bitmap = null;
      void globalThis.createImageBitmap(blob).then(image => {
        if (!valid()) { image.close?.(); return; }
        bitmap = image;
        const scale = Math.min(1, 2048 / Math.max(image.width, image.height));
        imageCanvas.width = Math.max(1, Math.round(image.width * scale));
        imageCanvas.height = Math.max(1, Math.round(image.height * scale));
        imageCanvas.getContext('2d')?.drawImage(image, 0, 0, imageCanvas.width, imageCanvas.height);
      }).catch(onError);
      disposeReader = () => bitmap?.close?.();
      return;
    }
    const media = slot.querySelector('img,video,audio');
    if (!media) return;
    if (v.stream) {
      disposeReader = window.CsmMp4.open({ video: media, size: entry.size, read, thumbnail: false, onError });
      return;
    }
    const fail = () => onError(new Error('当前设备无法解码此文件，或文件已损坏。'));
    media.addEventListener('error', fail, { once: true });
    disposeReader = () => {
      media.removeEventListener('error', fail);
      media.pause?.();
      media.removeAttribute('src');
      media.load?.();
    };
  }

  function resetViewerUrl() {
    unmountReader();
    if (activeViewerUrl) {
      try { URL.revokeObjectURL(activeViewerUrl); } catch { /* 忽略回收失败 */ }
      activeViewerUrl = '';
    }
  }

  function resetViewer() {
    viewerSeq += 1;
    resetViewerUrl();
    imageGesture = null;
    if (state.videoFullscreen) unlockFullscreenOrientation();
    state.videoFullscreen = false;
    state.imageFullscreen = null;
    state.viewer = emptyViewer();
  }

  function updateViewerDom() {
    const slot = document.getElementById('viewer-slot');
    if (!slot || subpage() !== 'detail') return;
    unmountReader();
    imageGesture = null;
    slot.innerHTML = viewerSlotHtml();
    mountReader();
    const fullscreenVideo = fullscreenVideoSection();
    if (fullscreenVideo) bindFullscreenVideo(fullscreenVideo);
  }

  function bytesFromBase64(base64) {
    const binary = atob(base64 || '');
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  function chunkReader(entry, valid) {
    const jobId = state.status.jobId;
    function check() {
      if (!valid() || !canManage() || state.status.jobId !== jobId) throw new Error('文件读取已取消。');
    }
    return async (offset, length) => {
      if (!Number.isSafeInteger(offset) || !Number.isInteger(length) || offset < 0 || length < 0 || length > VIEWER_CHUNK_SIZE || offset + length > entry.size) throw new Error('文件读取范围无效。');
      const bytes = new Uint8Array(length);
      let filled = 0;
      while (filled < length) {
        check();
        const start = offset + filled;
        const data = await invoke('ui.files.readChunk', { jobId, path: entry.path, offset: start, length: length - filled });
        check();
        const part = bytesFromBase64(data.base64);
        if (data.total !== entry.size || data.offset !== start || !part.length || data.nextOffset !== start + part.length || filled + part.length > length) {
          throw new Error('文件大小已变化或读取不完整，请重新扫描。');
        }
        bytes.set(part, filled);
        filled += part.length;
      }
      return bytes;
    };
  }

  function base64FromBytes(bytes) {
    let binary = '';
    const step = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += step) {
      binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + step)));
    }
    return btoa(binary);
  }

  async function blobDataUrl(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return `data:${blob.type || 'application/octet-stream'};base64,${base64FromBytes(bytes)}`;
  }

  async function mediaBlob(entry, read, limit, onProgress) {
    if (!entry.size) throw new Error('这是一个空文件。');
    if (entry.size > limit) throw new Error(`文件大小 ${formatBytes(entry.size)} 超过内嵌查看上限 ${formatBytes(limit)}。`);
    const parts = [];
    for (let start = 0; start < entry.size; start += VIEWER_CHUNK_SIZE) {
      const bytes = await read(start, Math.min(VIEWER_CHUNK_SIZE, entry.size - start));
      parts.push(bytes);
      onProgress?.(start + bytes.length);
    }
    return new Blob(parts, { type: mimeForEntry(entry, entry.category) });
  }

  const thumbCache = new Map();
  const thumbQueue = new Set();
  let thumbBusy = false;
  let thumbObserver = null;
  let activeThumb = null;
  let cancelDecode = null;
  let thumbRevision = 0;

  function stopThumbnails() {
    ++thumbRevision;
    thumbObserver?.disconnect();
    thumbObserver = null;
    thumbQueue.clear();
    cancelDecode?.();
    window.removeEventListener?.('scroll', checkVisible);
    window.removeEventListener?.('resize', checkVisible);
  }

  function releaseThumbnails() {
    stopThumbnails();
    thumbCache.clear();
  }

  function applyThumbnail(node, url) {
    node.innerHTML = `<img class="row-thumb" src="${esc(url)}" alt="">`;
    node.classList.add('has-thumb');
  }

  async function thumbnail(entry, valid) {
    const video = entry.category === 'video';
    const read = chunkReader(entry, valid);
    const stream = video && entry.size > THUMB_VIDEO_LIMIT && canStreamMp4(entry);
    const blob = stream ? null : await mediaBlob(entry, read, video ? THUMB_VIDEO_LIMIT : THUMB_IMAGE_LIMIT);
    if (!valid()) return;
    const media = document.createElement(video ? 'video' : 'img');
    let url, timer, stop, frame, frameTimer;
    try {
      await new Promise((resolve, reject) => {
        cancelDecode = () => reject(new Error('缩略图已取消'));
        timer = window.setTimeout(cancelDecode, stream ? 18000 : 8000);
        media.onerror = cancelDecode;
        if (video) {
          media.muted = true;
          media.playsInline = true;
          media.preload = 'auto';
          // 部分 WebView 在 loadeddata 时尚未提交首帧，直接 drawImage 会得到全透明画布。
          media.onloadeddata = () => {
            frame = media.requestVideoFrameCallback?.(resolve);
            frameTimer = window.setTimeout(resolve, 120);
          };
          media.hidden = true;
          document.body.appendChild(media);
        } else media.onload = resolve;
        if (stream) {
          stop = window.CsmMp4.open({ video: media, size: entry.size, read, thumbnail: true, onError: reject });
        } else {
          url = URL.createObjectURL(blob);
          media.src = url;
        }
      });
      if (!valid()) return;
      const width = video ? media.videoWidth : media.naturalWidth;
      const height = video ? media.videoHeight : media.naturalHeight;
      if (!width || !height) throw new Error('无法读取画面');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 96;
      const side = Math.min(width, height);
      const context = canvas.getContext('2d', { willReadFrequently: video });
      for (let attempt = 0; ; attempt++) {
        if (!valid()) return;
        context.drawImage(media, (width - side) / 2, (height - side) / 2, side, side, 0, 0, 96, 96);
        if (!video || context.getImageData(0, 0, 96, 96).data.some((v, i) => i % 4 === 3 && v !== 0)) {
          return canvas.toDataURL('image/webp', 0.8);
        }
        if (attempt >= 3) throw new Error('未取得可显示的视频帧。');
        if (attempt === 0 && media.seekable.length) {
          const start = media.seekable.start(0);
          media.currentTime = start + Math.min(0.25, (media.seekable.end(0) - start) / 2);
        }
        await new Promise(resolve => window.setTimeout(resolve, 80));
      }
    } finally {
      cancelDecode = null;
      window.clearTimeout(timer);
      window.clearTimeout(frameTimer);
      if (frame !== undefined) media.cancelVideoFrameCallback?.(frame);
      media.onerror = media.onload = media.onloadeddata = null;
      stop?.();
      media.removeAttribute('src');
      media.load?.();
      media.remove();
      if (url) URL.revokeObjectURL(url);
    }
  }

  async function drainThumbnailQueue() {
    if (thumbBusy) return;
    thumbBusy = true;
    try {
      while (thumbQueue.size) {
        const node = thumbQueue.values().next().value;
        thumbQueue.delete(node);
        const entry = findEntry(node.dataset.thumb);
        if (!entry || !thumbnailAttributes(entry)) continue;
        const job = state.status.jobId;
        const revision = thumbRevision;
        const valid = () => revision === thumbRevision && node.isConnected && node.dataset.visible === '1'
          && !subpage() && canManage() && state.status.jobId === job;
        if (!valid()) continue;
        const key = `${job}:${entry.modifiedAt}:${entry.size}:${entry.path}`;
        activeThumb = node;
        node.classList.add('thumb-loading');
        try {
          const url = thumbCache.get(key) || await thumbnail(entry, valid);
          if (!valid() || !url) continue;
          thumbCache.delete(key);
          if (thumbCache.size >= 80) thumbCache.delete(thumbCache.keys().next().value);
          thumbCache.set(key, url);
          applyThumbnail(node, url);
          thumbObserver?.unobserve(node);
        } catch {
          if (valid()) node.classList.add('thumb-failed');
        } finally {
          activeThumb = null;
          node.classList.remove('thumb-loading');
        }
      }
    } finally { thumbBusy = false; }
  }

  function visibility(node, visible) {
    if (!node.isConnected || node.classList.contains('has-thumb') || node.classList.contains('thumb-failed')) return;
    node.dataset.visible = visible ? '1' : '';
    if (visible) {
      thumbQueue.add(node);
      void drainThumbnailQueue();
    } else {
      thumbQueue.delete(node);
      if (node === activeThumb) cancelDecode?.();
    }
  }

  function checkVisible() {
    for (const node of document.querySelectorAll('[data-thumb]')) {
      const rect = node.getBoundingClientRect();
      const visible = rect.bottom >= -100 && rect.top <= window.innerHeight + 100;
      if ((node.dataset.visible === '1') !== visible) visibility(node, visible);
    }
  }

  function observeThumbnails() {
    stopThumbnails();
    if (subpage() || !canManage() || document.hidden) return;
    const nodes = document.querySelectorAll('[data-thumb]');
    if (!nodes.length) return;
    if (typeof IntersectionObserver === 'undefined') {
      for (const node of nodes) node.dataset.visible = '';
      window.addEventListener('scroll', checkVisible, { passive: true });
      window.addEventListener('resize', checkVisible);
      checkVisible();
      return;
    }
    const revision = thumbRevision;
    thumbObserver = new IntersectionObserver(entries => {
      if (revision !== thumbRevision) return;
      for (const entry of entries) visibility(entry.target, entry.isIntersecting);
    }, { rootMargin: '100px' });
    for (const node of nodes) thumbObserver.observe(node);
  }

  document.addEventListener?.('visibilitychange', observeThumbnails);
  window.addEventListener('pagehide', () => { releaseThumbnails(); });
  window.addEventListener('pageshow', event => {
    if (!state.detailOpen || state.selected?.kind !== 'file' || !canManage() || !viewerTypeFor(state.selected)) return;
    if (event.persisted || state.viewer.status === 'idle') {
      render();
      void loadViewer();
    }
  });

  const HEX_PAGE = 1024;

  function hexLines(bytes, offset) {
    const lines = [];
    for (let i = 0; i < bytes.length; i += 8) {
      const row = bytes.subarray(i, i + 8);
      const address = (offset + i).toString(16).padStart(8, '0');
      const hex = Array.from(row, byte => byte.toString(16).padStart(2, '0')).join(' ');
      const chars = Array.from(row, byte => byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : '.').join('');
      lines.push(`${address}  ${hex.padEnd(23)}  ${chars}`);
    }
    return lines.join('\n');
  }

  function parentFolder(folder) {
    return folder.slice(0, folder.slice(0, -1).lastIndexOf('/') + 1);
  }

  function archiveRows(v) {
    const folder = v.folder || '';
    const folders = new Set();
    const files = [];
    for (const item of v.entries) {
      if (!item.name.startsWith(folder)) continue;
      const rest = item.name.slice(folder.length);
      if (!rest) continue;
      const slash = rest.indexOf('/');
      if (slash >= 0 || item.directory) folders.add(folder + (slash >= 0 ? rest.slice(0, slash + 1) : rest + '/'));
      else files.push(item);
    }
    const up = folder ? `<div class="archive-path"><button class="text-link" data-action="archive-folder" data-folder="${esc(parentFolder(folder))}">${icon('chevronLeft')}上一级</button><bdi>${esc(folder)}</bdi></div>` : '';
    const dirs = [...folders].map(path => `<button class="archive-row" data-action="archive-folder" data-folder="${esc(path)}"><span class="archive-icon">${icon('folder')}</span><bdi class="archive-name">${esc(path.slice(folder.length))}</bdi><span class="archive-meta">目录</span></button>`);
    const rows = files.map(item => `<button class="archive-row archive-file-row" data-action="archive-entry" data-name="${esc(item.name)}"><span class="archive-icon">${icon('file')}</span><bdi class="archive-name">${esc(item.name.slice(folder.length))}</bdi><span class="archive-meta">${formatBytes(item.size)}</span></button>`);
    return `${up}<div class="archive-list">${[...dirs, ...rows].join('') || '<p class="viewer-message-inline">当前目录没有可显示的条目。</p>'}</div>`;
  }

  function imageView(src, name, fullscreen = false) {
    const media = src ? `<img class="viewer-image" src="${esc(src)}" alt="${esc(name)}" draggable="false">` : `<canvas class="viewer-image viewer-image-canvas" aria-label="${esc(name)}"></canvas>`;
    const action = fullscreen ? 'image-zoom' : 'image-fullscreen';
    const label = fullscreen ? '放大或还原图片，支持双指缩放与拖动' : '全屏查看图片，支持双指缩放';
    return `<div class="image-pan"><button class="image-zoom" data-action="${action}" aria-label="${label}" aria-pressed="false">${media}</button><span class="image-zoom-indicator" aria-hidden="true">100%</span></div>`;
  }

  function viewerSlotHtml() {
    const entry = state.selected;
    const kind = viewerTypeFor(entry);
    if (!kind || !state.detailOpen || !canManage()) return '';
    const v = state.viewer;
    const modes = `<nav class="viewer-modes" aria-label="查看方式">
      <button data-action="view-file" aria-pressed="${v.type === kind}">${viewerActionLabel(kind)}</button>
      ${kind === 'pdf' ? `<button data-action="view-text" aria-pressed="${v.type === 'document'}">提取文字</button>` : ''}
      <button data-action="view-hex" aria-pressed="${v.type === 'hex'}">十六进制</button>
      <span class="viewer-version">v${APP_VERSION} · ${esc(v.status || 'idle')}</span>
    </nav>`;
    return modes + (v.notice ? `<p class="viewer-hint">${esc(v.notice)}</p>` : '') + viewerContentHtml(entry, v);
  }

  function viewerContentHtml(entry, v) {
    if (v.status === 'idle') {
      return `<section class="viewer-block viewer-empty"><div class="viewer-head"><strong>文件查看器</strong></div><p>查看器尚未启动。</p><button class="btn btn-secondary full-width" data-action="view-file">${icon('refresh')}开始读取</button></section>`;
    }
    if (v.status === 'loading') {
      const total = v.totalBytes || entry.size || 0;
      const percent = total > 0 ? Math.max(0, Math.min(100, Math.round((v.progress || 0) / total * 100))) : 0;
      const mediaLoading = ['image', 'video', 'audio'].includes(v.type);
      return `<section class="viewer-block viewer-loading">
        <div class="viewer-head"><strong>${mediaLoading ? '正在读取文件' : '正在解析内容'}</strong><span class="scan-spinner" aria-hidden="true"></span></div>
        <div class="viewer-progress"><span style="width:${percent}%"></span></div>
        <small>${mediaLoading && total > 0 ? `${formatBytes(v.progress || 0)} / ${formatBytes(total)}` : '请稍候…'}</small>
      </section>`;
    }
    if (v.status === 'error') {
      return `<section class="viewer-block viewer-error"><div class="viewer-head"><strong>无法查看</strong></div><p>${esc(v.error || '读取失败。')}</p><button class="btn btn-secondary full-width" data-action="view-file">${icon('refresh')}重试</button></section>`;
    }
    if (v.status === 'ready') {
      const type = v.type;
      if (type === 'hex') {
        const end = v.offset + v.bytes.length;
        const pages = Math.max(1, Math.ceil(entry.size / HEX_PAGE));
        return `<section class="viewer-block viewer-hex">
          <div class="hex-bar"><button data-action="view-hex" data-offset="${v.offset - HEX_PAGE}" ${v.offset === 0 ? 'disabled' : ''}>上一页</button>
          <span>${formatCount(v.offset / HEX_PAGE + 1)} / ${formatCount(pages)}</span>
          <button data-action="view-hex" data-offset="${end}" ${end >= entry.size ? 'disabled' : ''}>下一页</button></div>
          <pre class="hex-content" tabindex="0">${esc(hexLines(v.bytes, v.offset) || '（空文件）')}</pre></section>`;
      }
      if (type === 'pdf') {
        return `<section class="viewer-block viewer-pdf"><div class="pdf-bar">
          <button data-pdf="prev" disabled aria-label="上一页">${icon('chevronLeft')}</button>
          <button data-pdf="out" disabled aria-label="缩小">−</button>
          <span data-pdf-status role="status">PDF 加载中…</span>
          <button data-pdf="in" disabled aria-label="放大">+</button>
          <button data-pdf="next" disabled aria-label="下一页">${icon('chevronRight')}</button>
        </div><div class="pdf-viewport"><canvas aria-label="PDF 页面"></canvas></div></section>`;
      }
      if (type === 'image') return imageView(v.url, entry.name);
      if (type === 'video') return `<section class="viewer-block media-viewer${state.videoFullscreen ? ' is-fullscreen' : ''}">
        <div class="media-toolbar"><bdi class="media-name">${esc(entry.name)}</bdi><button class="mini-btn" data-action="video-fullscreen" aria-label="${state.videoFullscreen ? '退出全屏播放' : '全屏播放'}" aria-pressed="${state.videoFullscreen}">${icon(state.videoFullscreen ? 'close' : 'expand')}${state.videoFullscreen ? '退出全屏' : '全屏播放'}</button></div>
        <video class="viewer-video" controls playsinline preload="metadata" ${v.stream ? '' : `src="${esc(v.url)}"`}></video>
      </section>`;
      if (type === 'audio') return `<section class="viewer-block audio-viewer"><span class="viewer-audio-art">${icon('audio')}</span><audio class="viewer-audio" controls preload="metadata" src="${esc(v.url)}"></audio></section>`;
      if (type === 'document') {
        if (v.text !== null && v.text !== undefined) {
          const label = (v.format || 'text').toUpperCase();
          return `<section class="viewer-block viewer-document">
            <div class="viewer-head"><strong>${esc(label)} 文档内容</strong><button class="text-link" data-action="view-text">重新读取</button></div>
            ${v.message ? `<small>${esc(v.message)}</small>` : ''}
            <pre tabindex="0" class="viewer-document-text${/^(xlsx|xlsm|ods|tsv)$/i.test(label) ? ' tabular' : ''}">${esc(v.text || '（空文件）')}</pre>
            ${v.truncated ? '<small>内容较长，仅显示部分内容。</small>' : ''}
          </section>`;
        }
        return `<section class="viewer-block viewer-message">${icon('doc')}<p>${esc(v.message || '该文档格式暂不支持内嵌查看。')}</p></section>`;
      }
      if (type === 'archive' || type === 'package') {
        if (v.supported === false) {
          return `<section class="viewer-block viewer-message">${icon(type === 'package' ? 'package' : 'zip')}<p>${esc(v.message || '该压缩格式暂不支持在线展开。')}</p></section>`;
        }
        if (v.archiveEntry) {
          const entry = v.archiveEntry;
          if (entry.loading) {
            return `<section class="viewer-block viewer-loading"><div class="viewer-head"><strong>正在读取条目…</strong><button class="text-link" data-action="archive-entry-back">返回压缩包</button></div><small>${esc(entry.name)}</small></section>`;
          }
          return `<section class="viewer-block viewer-archive-entry">
            <div class="viewer-head"><strong>${esc(entry.name)}</strong><button class="text-link" data-action="archive-entry-back">返回压缩包</button></div>
            ${entry.supported === false
              ? `<p class="viewer-message-inline">${esc(entry.message || '该条目暂不支持查看。')}</p>`
              : entry.kind === 'text'
                ? `<pre class="viewer-document-text">${esc(entry.text || '（空文件）')}</pre>${entry.truncated ? '<small>内容较长，仅显示前 256 KiB。</small>' : ''}`
                : entry.kind === 'image'
                  ? imageView(entry.imageFallback ? entry.url : (entry.base64 ? `data:${entry.mime || 'image/*'};base64,${entry.base64}` : ''), entry.name)
                  : `<p class="viewer-hint">${esc(entry.message || '二进制文件 · 十六进制预览')}</p><pre class="hex-content" tabindex="0">${esc((entry.hex || '').replace(/((?:[a-f0-9]{2} ){8})/gi, '$1\n'))}</pre>${entry.truncated ? '<small>仅显示部分字节。</small>' : ''}`}
            ${entry.supported === false ? '' : `<small>${formatBytes(entry.size || 0)}</small>`}
          </section>`;
        }
        return `<section class="viewer-block viewer-archive">
          <div class="viewer-head"><strong>${type === 'package' ? '安装包内容' : '压缩包内容'} · ${esc((v.format || '').toUpperCase())}</strong><span class="archive-count">共 ${formatCount(v.total || 0)} 项</span></div>
          ${archiveRows(v)}
          ${v.truncated ? `<small>${esc(v.message || `仅展示前 ${formatCount(v.entries.length)} 项。`)}</small>` : ''}
        </section>`;
      }
      return `<section class="viewer-block viewer-error"><div class="viewer-head"><strong>无法显示查看内容</strong></div><p>查看器状态异常（${esc(v.status || 'unknown')} / ${esc(type || 'unknown')}）。</p><button class="btn btn-secondary full-width" data-action="view-file">${icon('refresh')}重新读取</button></section>`;
    }
    return `<section class="viewer-block viewer-error"><div class="viewer-head"><strong>无法显示查看内容</strong></div><p>查看器状态异常（${esc(v.status || 'unknown')}）。</p><button class="btn btn-secondary full-width" data-action="view-file">${icon('refresh')}重新读取</button></section>`;
  }

  function detailPageHtml() {
    const item = state.selected;
    if (state.imageFullscreen && item.kind === 'file') {
      return `<section class="detail-page image-fullscreen-page" aria-label="全屏查看图片">
        <header class="subpage-header image-fullscreen-header">
          <button class="icon-btn" data-action="back" aria-label="退出全屏">${icon('chevronLeft')}</button>
          <h1 title="${esc(item.name)}"><bdi>${esc(item.name)}</bdi></h1>
          <button class="icon-btn" data-action="close-detail" aria-label="关闭详情">${icon('close')}</button>
        </header>
        <div class="image-fullscreen-stage">${imageView(state.imageFullscreen.src, item.name, true)}</div>
      </section>`;
    }
    const readOnly = !canManage() || item.protected;
    const isDirectory = item.kind === 'directory';
    const hasViewer = item.kind === 'file' && canManage();
    const noteText = state.notes.entries[item.path]?.text || '';
    let actionButtons = '';
    if (isDirectory) {
      actionButtons += `<button class="btn btn-secondary" data-action="detail-open-folder-item">${icon('folder')}打开目录</button>`;
    } else if (item.parentPath) {
      actionButtons += `<button class="btn btn-secondary" data-action="browse-parent">${icon('folder')}所在目录</button>`;
    }
    actionButtons += `<button class="btn btn-secondary" data-action="rename" ${readOnly ? 'disabled' : ''}>${icon('doc')}重命名</button>`;
    actionButtons += `<button class="btn btn-secondary" data-action="move" ${readOnly ? 'disabled' : ''}>${icon('folder')}移动</button>`;
    actionButtons += `<button class="btn btn-secondary" data-action="ai-analyze" ${!canManage() || state.ai.loading ? 'disabled' : ''}>${icon('aiNotes')}${state.ai.loading ? 'AI 分析中…' : 'AI 只读分析'}</button>`;
    actionButtons += `<button class="btn btn-danger" data-action="trash" ${readOnly ? 'disabled' : ''}>${icon('trash')}移入回收站</button>`;

    const note = item.protected ? '系统或插件目录受保护，内容可查看，但不能修改。'
      : !canManage() ? '完成扫描后才能预览内容或管理文件。'
        : '移入回收站可恢复，不会立即释放空间。';
    return `<section class="detail-page" aria-label="文件详情">
      <header class="subpage-header">
        <button class="icon-btn" data-action="back" aria-label="返回">${icon('chevronLeft')}</button>
        <h1 title="${esc(item.name)}"><bdi>${esc(item.name)}</bdi></h1>
        <button class="icon-btn" data-action="close-detail" aria-label="关闭详情">${icon('close')}</button>
      </header>
      ${!canManage() ? `<div id="scan-chip" class="scan-chip-slot">${scanChipHtml()}</div>` : ''}
      <div class="detail-summary">
        <span class="detail-summary-icon tint-${entryTint(item)}">${icon(entryIcon(item))}</span>
        <div class="detail-summary-copy">
          <span class="detail-summary-kind">${esc(isDirectory ? '目录' : categoryLabel(item.category))}<span class="detail-summary-type">${esc(entryType(item))}</span></span>
          <p class="detail-summary-path"><bdi>${esc(item.path)}</bdi></p>
          <div class="detail-summary-chips">
            <span class="detail-chip">${icon('storage')}${esc(entrySize(item))}</span>
            <span class="detail-chip">${icon('clock')}${esc(formatDate(item.modifiedAt))}</span>
            ${isDirectory ? '' : `<span class="detail-chip">${icon('file')}块占用 ${esc(entrySize(item, 'allocatedBytes'))}</span>`}
          </div>
        </div>
      </div>
      ${readOnly ? `<p class="protected-note">${esc(note)}</p>` : ''}
      ${hasViewer ? `<section class="detail-section detail-viewer-section">
        <h2 class="detail-section-title">内容预览</h2>
        <div id="viewer-slot">${viewerSlotHtml()}</div>
      </section>` : ''}
      <section class="detail-section detail-actions-section">
        <h2 class="detail-section-title">操作</h2>
        <div class="detail-actions">${actionButtons}</div>
        ${!readOnly ? `<p class="detail-note">${note}</p>` : ''}
      </section>
      ${state.ai.analysis ? `<section class="ai-result"><strong>${icon('aiNotes')}AI 只读分析</strong><p>${esc(state.ai.analysis)}</p></section>` : ''}
      <details class="detail-fold">
        <summary>
          <span class="detail-fold-title">${icon('info')}<span>文件信息</span></span>
          <small>${esc(entryType(item))} · ${esc(formatDate(item.modifiedAt))}</small>
          <span class="detail-fold-chevron" aria-hidden="true">${icon('chevronRight')}</span>
        </summary>
        <dl class="file-facts">
          <dt>完整路径</dt><dd><bdi>${esc(item.path)}</bdi></dd>
          <dt>文件类型</dt><dd>${esc(entryType(item))} · ${esc(categoryLabel(item.category))}</dd>
          <dt>修改时间</dt><dd>${esc(formatDate(item.modifiedAt))}</dd>
          <dt>文件大小</dt><dd>${entrySize(item)} · 块占用估算 ${entrySize(item, 'allocatedBytes')}</dd>
        </dl>
      </details>
      <section class="detail-section detail-ai-section">
        <div class="detail-section-head"><h2 class="detail-section-title">AI 说明</h2><span class="detail-section-meta">${noteText ? '已生成' : '尚未生成'}</span></div>
        <p class="detail-ai-note${noteText ? '' : ' empty'}">${noteText ? esc(noteText) : '尚未生成。可在“设置 → AI 分析与说明”中开启自动补充，或生成当前列表说明。'}</p>
      </section>
    </section>`;
  }

  function dialogLabels(mode) {
    return {
      rename: ['重命名', '保存名称'],
      move: ['移动项目', '移动'],
      trash: ['移入回收站？', '移入回收站'],
      restore: ['恢复项目？', '恢复'],
      purge: ['永久删除？', '永久删除'],
      'trash-restore-selection': ['恢复所选项目？', '恢复'],
      'trash-purge-selection': ['永久删除所选？', '永久删除'],
      'create-folder': ['新建文件夹', '创建'],
      'create-file': ['新建文本文件', '创建'],
      'selection-move': ['移动选中项目', '移动'],
      'selection-trash': ['移入回收站？', '移入回收站'],
      'clean-empty': ['空目录移入回收站？', '移入回收站'],
      'clean-cache': ['缓存目录移入回收站？', '移入回收站'],
      rescan: ['重新扫描？', '开始扫描']
    }[mode] || ['确认操作', '确定'];
  }

  function dialogReady(dialog) {
    if (!dialog) return false;
    const value = (dialog.value || '').trim();
    if (dialog.mode === 'rename' || dialog.mode === 'move' || dialog.mode === 'selection-move' || dialog.mode === 'create-folder' || dialog.mode === 'create-file') return Boolean(value);
    if (dialog.mode === 'purge' || dialog.mode === 'trash-purge-selection') return value === '永久删除';
    return true;
  }

  function movePickerHtml(d) {
    const picker = d.picker;
    if (!picker?.open) {
      return `<div class="dialog-picker"><button class="mini-btn" data-action="picker-open">${icon('folder')}浏览选择目录</button></div>`;
    }
    const root = state.status?.rootPath || '/';
    const parent = picker.path === '/' ? '/' : (picker.path.slice(0, picker.path.lastIndexOf('/')) || '/');
    return `<div class="dialog-picker">
      <div class="picker-head">
        <button class="mini-btn" data-action="picker-root" title="回到扫描根目录">${icon('storage')}根目录</button>
        <button class="mini-btn" data-action="picker-parent" ${picker.path === root || picker.path === '/' ? 'disabled' : ''}>${icon('chevronLeft')}上一级</button>
        <button class="mini-btn" data-action="picker-choose">${icon('check')}选择此目录</button>
      </div>
      <div class="picker-path" title="${esc(picker.path)}">${esc(picker.path)}</div>
      ${picker.error ? `<p class="chat-error">${esc(picker.error)}</p>` : ''}
      <div class="picker-list">
        ${picker.loading ? '<div class="picker-empty">正在读取目录…</div>' : picker.items.length ? picker.items.map(item => `<button class="picker-item" data-action="picker-goto" data-path="${esc(item.path)}" ${item.protected ? 'disabled' : ''}>${icon('folder')}<span>${esc(item.name)}</span></button>`).join('') : '<div class="picker-empty">此目录没有子文件夹</div>'}
      </div>
      <button class="mini-btn" data-action="picker-close">收起目录选择</button>
    </div>`;
  }

  async function loadMovePickerDirectory(pathname) {
    const d = state.dialog;
    if (!d) return;
    const target = typeof pathname === 'string' && pathname.startsWith('/') ? pathname : (state.status?.rootPath || '/');
    d.picker = { open: true, path: target, loading: true, error: '', items: [] };
    render();
    try {
      const data = await invoke('ui.scan.files', { jobId: state.status.jobId, mode: 'directory', directoryPath: target, sortBy: 'name', limit: 200 });
      if (state.dialog !== d || !d.picker) return;
      d.picker.loading = false;
      d.picker.path = target;
      d.picker.items = (data.items || []).filter(item => item.kind === 'directory').sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'));
      d.value = target;
    } catch (error) {
      if (state.dialog !== d || !d.picker) return;
      d.picker.loading = false;
      d.picker.error = `无法读取目录：${error instanceof Error ? error.message : String(error)}`;
    }
    render();
  }

  function dialogHtml() {
    const d = state.dialog;
    if (!d) return '';
    const [title, confirmLabel] = dialogLabels(d.mode);
    let input = '';
    if (d.mode === 'rename' || d.mode === 'move' || d.mode === 'selection-move' || d.mode === 'create-folder' || d.mode === 'create-file') {
      const fieldLabel = d.mode === 'rename' ? '新名称' : d.mode === 'move' || d.mode === 'selection-move' ? '目标目录' : '名称';
      const placeholder = d.mode === 'rename' ? '输入新名称' : d.mode === 'move' || d.mode === 'selection-move' ? '/path/to/directory' : d.mode === 'create-folder' ? '输入文件夹名称' : '例如 notes.txt';
      input = `<label class="form-field"><span>${fieldLabel}</span><input id="dialog-input" value="${esc(d.value)}" placeholder="${placeholder}" autocomplete="off" spellcheck="false"></label>${d.mode === 'move' || d.mode === 'selection-move' ? movePickerHtml(d) : ''}`;
    } else if (d.mode === 'purge' || d.mode === 'trash-purge-selection') {
      input = `<label class="form-field"><span>输入“永久删除”以继续</span><input id="dialog-input" value="${esc(d.value)}" autocomplete="off"></label>`;
    }
    const danger = d.mode === 'trash' || d.mode === 'purge' || d.mode === 'trash-purge-selection' || d.mode === 'selection-trash' || d.mode === 'clean-empty' || d.mode === 'clean-cache';
    return `<div class="csm-dialog-panel" role="region" aria-labelledby="dialog-title">
        <div class="csm-dialog-head"><h2 id="dialog-title" class="csm-dialog-title">${title}</h2><button class="icon-btn" data-action="close-dialog" aria-label="关闭对话框" ${d.busy ? 'disabled' : ''}>${icon('close')}</button></div>
        <p class="csm-dialog-body">${esc(d.message)}</p>
        ${input}
        ${d.error ? `<p class="csm-dialog-error" role="alert">${esc(d.error)}</p>` : ''}
        <div class="csm-dialog-actions">
          <button class="btn btn-secondary" data-action="close-dialog" ${d.busy ? 'disabled' : ''}>取消</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm-dialog" ${d.busy || !dialogReady(d) ? 'disabled' : ''}>${d.busy ? '处理中…' : confirmLabel}</button>
        </div>
      </div>`;
  }

  function primaryBrowseTarget() {
    const home = state.locations.find(item => item.key === 'home');
    if (home && withinPath(home.path, state.status?.rootPath || '/')) return home.path;
    return state.status?.rootPath || '/';
  }

  function createParentPath() {
    const root = state.status?.rootPath || '/';
    const b = state.browse;
    if (b.mode === 'directory' && withinPath(b.dirPath, root)) return b.dirPath;
    if (b.dirPath && withinPath(b.dirPath, root)) return b.dirPath;
    return root;
  }

  function findEntry(pathname) {
    if (!pathname) return null;
    const lists = state.view === 'home' ? [state.home.recent]
      : state.view === 'analysis' ? [state.analysis.items, state.analysis.overview?.items || []]
        : [state.browse.items];
    for (const list of lists) {
      const found = list.find(item => item.path === pathname);
      if (found) return found;
    }
    return null;
  }

  function selectedBrowseEntries() {
    const selected = new Set(state.selection.paths);
    return (state.browse.items || []).filter(item => selected.has(item.path));
  }

  function clearSelection() {
    state.selection = { active: false, paths: [] };
  }

  function trashSelectedItems() {
    const ids = new Set(state.trashSelection?.ids || []);
    return (state.trash.items || []).filter(item => ids.has(item.id));
  }

  function clearTrashSelection() {
    state.trashSelection = emptyTrashSelection();
  }

  function startTrashSelection(id) {
    state.sheet = null;
    state.dialog = null;
    state.detailOpen = false;
    state.selected = null;
    state.trashSelection = { active: true, ids: id ? [id] : [] };
    render();
  }

  function toggleTrashSelection(id) {
    if (!id) return;
    const ids = new Set(state.trashSelection.ids);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    state.trashSelection = { active: true, ids: [...ids] };
    render();
  }

  function openTrashMenu(id) {
    const item = findTrashItem(id);
    if (!item) return;
    resetViewer();
    state.detailOpen = false;
    state.selected = null;
    state.dialog = null;
    state.sheet = { type: 'trash-menu', id };
    render();
  }

  function trashEntryOf(item) {
    return {
      name: item.name, path: item.originalPath, kind: item.kind,
      category: item.category || (item.kind === 'directory' ? 'folder' : 'other'),
      size: Number(item.size) || 0, allocatedBytes: Number(item.allocatedBytes) || 0,
      modifiedAt: Number(item.modifiedAt) || Number(item.deletedAt) || 0
    };
  }

  function sortTrashItems(items) {
    const t = state.trash;
    const sortBy = ['name', 'size', 'allocated', 'modified', 'type'].includes(t.sortBy) ? t.sortBy : 'modified';
    const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
    const extensionOf = (item) => {
      const name = String(item.name || '');
      const dot = name.lastIndexOf('.');
      return dot > 0 ? name.slice(dot + 1).toUpperCase() : '';
    };
    const compare = (left, right) => {
      let diff = 0;
      if (sortBy === 'allocated') diff = (Number(right.allocatedBytes) || 0) - (Number(left.allocatedBytes) || 0);
      else if (sortBy === 'size') diff = (Number(right.size) || 0) - (Number(left.size) || 0);
      else if (sortBy === 'modified') diff = (Number(right.modifiedAt) || 0) - (Number(left.modifiedAt) || 0);
      else if (sortBy === 'type') diff = collator.compare(extensionOf(left), extensionOf(right));
      return diff || collator.compare(String(left.name || ''), String(right.name || ''))
        || String(left.id || '').localeCompare(String(right.id || ''));
    };
    return [...(items || [])].sort((left, right) => {
      if (left.kind !== right.kind) {
        if (left.kind === 'directory') return -1;
        if (right.kind === 'directory') return 1;
      }
      return (t.reverse ? -1 : 1) * compare(left, right);
    });
  }

  function trashRowHtml(item) {
    const entry = trashEntryOf(item);
    const type = entryType(entry);
    const time = formatDate(entry.modifiedAt);
    const selecting = state.trashSelection.active;
    const selected = selecting && state.trashSelection.ids.includes(item.id);
    const selectBox = selecting ? `<span class="select-box${selected ? ' checked' : ''}" aria-hidden="true">${selected ? icon('check') : ''}</span>` : '';
    const cells = {
      name: `<span class="entry-name-cell">
          ${selectBox}
          <span class="entry-icon tint-${entryTint(entry)}">${icon(entryIcon(entry))}</span>
          <span class="entry-text">
            <bdi class="entry-title">${esc(item.name)}</bdi>
            <span class="entry-meta">${esc(type)} · 删除于 ${esc(formatRecentTime(item.deletedAt))}</span>
            <span class="entry-location" title="${esc(item.originalPath)}">原位置：${esc(item.originalPath)}</span>
          </span>
        </span>`,
      date: `<span class="file-time">${esc(time)}</span>`,
      type: `<span class="file-type">${esc(type)}</span>`,
      size: `<span class="file-size">${esc(formatBytes(item.size))}</span>`
    };
    return `<article class="file-card file-row trash-row${selecting ? ' selecting' : ''}${selected ? ' selected' : ''}" data-trash-id="${esc(item.id)}" data-path="${esc(item.originalPath)}">
      <button class="entry-main" data-action="trash-item-open" data-id="${esc(item.id)}" title="${esc(item.originalPath)}">
        ${state.columnOrder.map(key => cells[key] || '').join('\n')}
      </button>
      <button class="more-button" data-action="open-trash-more" data-id="${esc(item.id)}" aria-label="更多操作：${esc(item.name)}">${icon('more')}</button>
    </article>`;
  }

  function trashSelectionBarHtml() {
    const selection = state.trashSelection;
    if (!selection.active) return '';
    const items = trashSelectedItems();
    const ready = items.length > 0 && canManage();
    return `<div class="selection-bar" role="region" aria-label="回收站多选操作">
      <span>已选 <strong>${selection.ids.length}</strong> 项</span>
      <div class="selection-actions">
        <button class="mini-btn" data-action="trash-selection-restore" ${ready ? '' : 'disabled'}>${icon('restore')}恢复所选</button>
        <button class="mini-btn danger" data-action="trash-selection-purge" ${ready ? '' : 'disabled'}>${icon('trash')}永久删除</button>
      </div>
    </div>`;
  }

  function clipboardBarHtml() {
    const clip = state.clipboard;
    if (!clip?.mode || !Array.isArray(clip.paths) || !clip.paths.length) return '';
    const names = clip.paths.map(item => item.slice(item.lastIndexOf('/') + 1)).filter(Boolean);
    const preview = names.slice(0, 2).join('、');
    const more = names.length > 2 ? ` 等 ${names.length} 项` : '';
    const targetDir = state.browse.mode === 'directory' ? state.browse.dirPath : '';
    const pasteReady = Boolean(targetDir && canManage() && withinPath(targetDir, state.status?.rootPath || '/'));
    const pasteLabel = state.clipboardBusy ? '粘贴中…' : (clip.mode === 'cut' ? '粘贴（移动）到当前目录' : '粘贴到当前目录');
    return `<div class="clipboard-bar" role="region" aria-label="文件剪贴板">
      <span class="clipboard-copy"><strong>已${clip.mode === 'cut' ? '剪切' : '复制'} ${names.length} 项</strong><small>${esc(preview)}${esc(more)}${targetDir ? '' : ' · 请返回目录浏览后粘贴'}</small></span>
      <span class="clipboard-actions">
        <button class="mini-btn" data-action="clipboard-paste" ${pasteReady && !state.clipboardBusy ? '' : 'disabled'}>${icon('paste')}${pasteLabel}</button>
        <button class="mini-btn" data-action="clipboard-clear" ${state.clipboardBusy ? 'disabled' : ''}>${icon('close')}清空</button>
      </span>
    </div>`;
  }

  function setClipboardPaths(mode, paths) {
    const clean = collapseSelectionPaths(Array.isArray(paths) ? paths : []);
    if (!clean.length || !canManage()) { notify('请选择可操作的项目'); return; }
    if (clean.some(pathname => Boolean(findEntry(pathname)?.protected))) { notify('受保护的目录不能复制或剪切'); return; }
    state.clipboard = { mode: mode === 'cut' ? 'cut' : 'copy', paths: clean };
    state.sheet = null;
    clearSelection();
    notify(mode === 'cut' ? `已剪切 ${clean.length} 项，进入目标目录后点“粘贴到当前目录”。` : `已复制 ${clean.length} 项，进入目标目录后点“粘贴到当前目录”。`);
    render();
  }

  function setClipboard(mode) {
    const entries = selectedBrowseEntries();
    if (!entries.length || !canManage() || entries.some(entry => entry.protected)) { notify('请选择可操作的项目'); return; }
    setClipboardPaths(mode, entries.map(entry => entry.path));
  }

  async function pasteClipboard() {
    const clip = state.clipboard;
    if (!clip?.paths?.length || !clip.mode || state.clipboardBusy) return;
    if (!canManage()) { notify('完成扫描后才能粘贴'); return; }
    if (state.browse.mode !== 'directory') { notify('请返回目录浏览后粘贴'); return; }
    const jobId = state.status?.jobId;
    const root = state.status?.rootPath || '/';
    const targetDir = state.browse.dirPath;
    if (!jobId || !targetDir || !withinPath(targetDir, root)) { notify('当前目录不在扫描范围内'); return; }
    state.clipboardBusy = true;
    render();
    const isCut = clip.mode === 'cut';
    const done = [];
    const failures = [];
    let skipped = 0;
    try {
      for (const source of clip.paths) {
        const slash = source.lastIndexOf('/');
        const name = slash >= 0 ? source.slice(slash + 1) : source;
        if (!name) continue;
        const destinationPath = targetDir === '/' ? `/${name}` : `${targetDir.replace(/\/+$/, '')}/${name}`;
        try {
          if (isCut) {
            if (destinationPath === source) { skipped += 1; continue; }
            const result = await invoke('ui.files.move', { jobId, path: source, destinationPath });
            done.push({ from: source, to: result?.to || destinationPath });
          } else {
            const result = await invoke('ui.files.copy', { jobId, path: source, destinationPath, renameIfExists: true });
            done.push({ from: source, to: result?.to || destinationPath });
          }
        } catch (error) {
          failures.push({ path: source, message: error instanceof Error ? error.message : String(error) });
        }
      }
      if (isCut) {
        state.clipboard = failures.length
          ? { mode: 'cut', paths: failures.map(item => item.path) }
          : { mode: '', paths: [] };
      }
      if (done.length) {
        clearSelection();
        const failedPaths = new Set(failures.map(item => item.path));
        const refreshPaths = isCut
          ? [...clip.paths.filter(pathname => !failedPaths.has(pathname)), ...done.map(item => item.to)]
          : done.map(item => item.to);
        await refreshDirectoriesForPaths(jobId, refreshPaths, targetDir);
        await reloadCurrentViewAfterMutation();
      }
      const failedText = failures.length ? `，${failures.length} 项失败：${failures[0].message}` : '';
      const skippedText = skipped ? `（${skipped} 项已在目标目录，已跳过）` : '';
      notify(`${isCut ? '已移动' : '已粘贴'} ${done.length} 项到当前目录${skippedText}${failedText}。`);
    } finally {
      state.clipboardBusy = false;
      render();
    }
  }

  function startSelection(pathname) {
    state.sheet = null;
    state.dialog = null;
    state.detailOpen = false;
    state.selected = null;
    state.selection = { active: true, paths: pathname ? [pathname] : [] };
    render();
  }

  function toggleSelection(pathname) {
    if (!pathname) return;
    const selected = new Set(state.selection.paths);
    if (selected.has(pathname)) selected.delete(pathname);
    else selected.add(pathname);
    state.selection = { active: true, paths: [...selected] };
    render();
  }

  function openEntryMenu(pathname) {
    const entry = findEntry(pathname);
    if (!entry) return;
    resetViewer();
    state.detailOpen = false;
    state.selected = null;
    state.dialog = null;
    state.sheet = { type: 'entry-menu', path: pathname };
    render();
  }

  function collapseSelectionPaths(paths) {
    const unique = [...new Set((paths || []).filter(pathname => typeof pathname === 'string' && pathname.startsWith('/')))];
    unique.sort((left, right) => left.length - right.length || left.localeCompare(right));
    const result = [];
    for (const pathname of unique) {
      if (result.some(parent => pathname === parent || pathname.startsWith(parent.endsWith('/') ? parent : parent + '/'))) continue;
      result.push(pathname);
    }
    return result;
  }

  function setBrowseState(mode, opts = {}) {
    ++browseSeq;
    const root = state.status?.rootPath || '/';
    const previousDir = withinPath(state.browse.dirPath, root) ? state.browse.dirPath : defaultBrowseRoot();
    const b = state.browse;
    const keepItems = mode === 'directory' && opts.keepItems === true && Array.isArray(b.items) && b.items.length > 0;
    b.mode = mode;
    b.extension = '';
    b.types = [];
    if (!opts.keepSort) b.reverse = false;
    b.error = '';
    b.partial = false;
    b.cleanup = null;
    b.offset = 0;
    b.more = false;
    if (keepItems) {
      b.loading = false;
      b.listing = 'listed';
    } else {
      b.items = [];
      b.total = 0;
      b.loading = true;
      b.listing = 'queued';
    }
    if (mode === 'directory') {
      b.dirPath = opts.path && withinPath(opts.path, root) ? pathResolve(opts.path) : previousDir;
      b.category = '';
      b.query = '';
      b.searchOpen = false;
      if (opts.sortBy) b.sortBy = opts.sortBy;
      else if (!b.sortBy || !['name', 'size', 'allocated', 'modified'].includes(b.sortBy)) b.sortBy = 'name';
      else if (!opts.keepSort) b.sortBy = 'name';
    } else if (mode === 'category') {
      b.category = opts.category || '';
      b.query = '';
      b.searchOpen = false;
      b.dirPath = previousDir;
      b.sortBy = opts.sortBy || 'size';
    } else if (mode === 'search') {
      b.query = opts.query || '';
      b.searchOpen = true;
      b.category = '';
      if (opts.sortBy) b.sortBy = opts.sortBy;
    } else {
      b.category = '';
      b.query = '';
      b.searchOpen = false;
      b.dirPath = previousDir;
      b.sortBy = opts.sortBy || (mode === 'recent' ? 'modified' : mode === 'empty' ? 'name' : 'size');
    }
  }

  function pathResolve(value) {
    return value.replace(/\/+/g, '/').replace(/\/$/, '') || '/';
  }

  function stopPollTimer() {
    if (scanTimer !== null) window.clearTimeout(scanTimer);
    scanTimer = null;
  }

  function schedulePoll(delay = 800) {
    if (scanTimer !== null || !state.status?.jobId || (!isRunning() && state.status.state !== 'completed')) return;
    scanTimer = window.setTimeout(() => { scanTimer = null; void pollScan(); }, delay);
  }

  function applyStatus(status) {
    if (!status) return;
    state.status = status;
    if (status.rootPath) state.rootPath = status.rootPath;
    if (status.state === 'running') {
      state.cancelling = Boolean(state.cancelling || status.cancelRequested);
    } else {
      state.cancelling = false;
      state.starting = false;
    }
  }

  function applyHome(data) {
    state.status = data.status || null;
    if (state.status?.rootPath) state.rootPath = state.status.rootPath;
    if (state.status) {
      if (state.status.state === 'running') state.cancelling = Boolean(state.cancelling || state.status.cancelRequested);
      else { state.cancelling = false; state.starting = false; }
    }
    state.home.loaded = Boolean(data.loaded);
    state.home.categories = data.categories || [];
    state.home.recent = data.recent || [];
    state.home.counts = data.counts || emptyCounts();
  }

  async function loadHome(opts = {}) {
    if (state.home.busy) return;
    state.home.busy = true;
    const seq = ++homeSeq;
    try {
      const data = await invoke('ui.home', { rootPath: state.rootPath || '/' });
      if (seq !== homeSeq) return;
      applyHome(data);
      updateHomeDom();
      updateScanChip();
      maybeAutoGenerateNotes();
      if (isRunning()) schedulePoll(800);
      else if (state.status?.state === 'completed') schedulePoll(1500);
    } catch (error) {
      if (!opts.fromPoll) showError(error);
    } finally {
      if (seq === homeSeq) state.home.busy = false;
    }
  }

  function prepareScan() {
    releaseThumbnails();
    stopPollTimer();
    activePoll = null;
    ++browseSeq;
    ++analysisSeq;
    ++homeSeq;
    state.home.busy = false;
    state.starting = true;
    state.cancelling = false;
    state.error = '';
    updateScanChip();
  }

  async function startScan(rootPath = '/', opts = {}) {
    if (state.starting) return null;
    if (isRunning()) {
      if (!opts.force) { notify('扫描正在进行，请稍候'); return null; }
    }
    prepareScan();
    const fast = typeof opts.fast === 'boolean' ? opts.fast : state.fastScan;
    try {
      if (opts.initial) {
        state.fastScan = fast;
        render();
        await savePrefs({ fastScan: fast });
        if (state.guide.seen) {
          try { await invoke('ui.guide.set', { seen: true, version: GUIDE_VERSION }); } catch { /* 本地缓存已记录 */ }
        }
      }
      const started = await invoke('ui.scan.start', { rootPath, fast, ensure: opts.ensure === true });
      state.starting = false;
      state.status = started;
      state.rootPath = started.rootPath;
      state.trash = emptyTrashState();
      state.trashSelection = emptyTrashSelection();
      state.analysis.revision = null;
      if (!state.browse.dirPath || !withinPath(state.browse.dirPath, started.rootPath)) {
        state.browse.dirPath = primaryBrowseTarget();
      }
      if (!state.analysis.path || !withinPath(state.analysis.path, started.rootPath)) {
        state.analysis.path = started.rootPath;
      }
      pollFailures = 0;
      updateScanChip();
      schedulePoll(0);
      return started;
    } catch (error) {
      state.starting = false;
      updateScanChip();
      showError(error);
      schedulePoll(1500);
      return null;
    }
  }

  async function beginInitialScan(fast) {
    if (state.starting || !needsInitialScan()) return;
    await startScan('/', { fast, initial: true });
    render();
  }

  async function continueFullScan() {
    if (!canManage() || !(state.status.progress.foldedCount > 0)) return;
    prepareScan();
    try {
      const started = await invoke('ui.scan.expand', { jobId: state.status.jobId });
      state.starting = false;
      state.status = started;
      pollFailures = 0;
      notify('正在继续完整扫描，已完成的索引会保留。');
      render();
      schedulePoll(0);
    } catch (error) {
      state.starting = false;
      updateScanChip();
      schedulePoll(1500);
      showError(error);
    }
  }

  async function cancelScan() {
    if (!isRunning() || state.cancelling) return;
    state.cancelling = true;
    updateScanChip();
    try {
      await invoke('ui.scan.cancel', { jobId: state.status.jobId });
      stopPollTimer();
      schedulePoll(100);
    } catch (error) {
      state.cancelling = false;
      updateScanChip();
      showError(error);
    }
  }

  async function syncLiveIndex(status) {
    const previousRevision = Number(state.status?.indexRevision ?? -1);
    state.status = status;
    if (previousRevision === Number(status.indexRevision ?? -1)) return;
    if (state.view === 'home') {
      await loadHome({ fromPoll: true });
      return;
    }
    if (state.view === 'browse') {
      await loadBrowse({ silent: true, live: true });
      if (state.detailOpen && state.selected) {
        const data = await invoke('ui.scan.view', {
          jobId: status.jobId, directoryPath: state.browse.dirPath || status.rootPath,
          selectedPath: state.selected.path, sortBy: state.browse.sortBy,
          reverse: state.browse.reverse, foldersFirst: true, limit: PAGE_SIZE
        });
        if (!data.selected) {
          notify('当前文件已在容器外部删除。');
          closeDetail();
          return;
        }
        const previous = state.selected;
        state.selected = data.selected;
        const changed = previous.path !== data.selected.path || previous.size !== data.selected.size
          || previous.modifiedAt !== data.selected.modifiedAt || previous.kind !== data.selected.kind;
        if (changed) {
          resetViewer();
          render();
          if (state.autoRead && viewerTypeFor(state.selected)) void loadViewer();
        }
      }
      return;
    }
    if (state.view === 'analysis') {
      await loadAnalysis({ silent: true, live: true });
      return;
    }
    if (state.view === 'trash') await loadTrash();
  }

  async function pollScan() {
    if (activePoll || state.starting || !state.status?.jobId || (!isRunning() && state.status.state !== 'completed')) return;
    // 续扫沿用同一个 jobId，旧请求不能覆盖新一轮进度或清掉它的轮询锁。
    const poll = {};
    activePoll = poll;
    const jobAtStart = state.status.jobId;
    const wasRunning = isRunning();
    try {
      const status = await invoke('ui.scan.status', { jobId: jobAtStart });
      if (activePoll !== poll || state.status?.jobId !== jobAtStart) return;
      if (status.state === 'running') {
        state.status = status;
        state.cancelling = Boolean(state.cancelling || status.cancelRequested);
        updateScanChip();
        if (state.view === 'home') await loadHome({ fromPoll: true });
        else if (!subpage()) {
          if (state.view === 'browse' && state.browse.mode === 'directory' && !state.browse.searchOpen && state.browse.offset === 0) {
            await loadBrowse({ silent: true, live: true });
          } else if (state.view === 'analysis') {
            await loadAnalysis({ silent: true, live: true });
          }
        }
      } else if (wasRunning) {
        state.status = status;
        await onScanFinished();
      } else {
        let liveStatus = status;
        const watchedDirectory = state.view === 'browse' && state.browse.mode === 'directory' ? state.browse.dirPath
          : state.view === 'analysis' ? state.analysis.path
            : state.view === 'home' ? defaultBrowseRoot() : '';
        if (canManage() && watchedDirectory) {
          const refreshed = await invoke('ui.scan.refreshDirectory', { jobId: jobAtStart, directoryPath: watchedDirectory });
          if (activePoll !== poll || state.status?.jobId !== jobAtStart) return;
          if (refreshed?.changed || (Number.isFinite(refreshed?.revision) && refreshed.revision !== liveStatus.indexRevision)) {
            liveStatus = { ...liveStatus, indexRevision: refreshed.revision };
          }
        }
        await syncLiveIndex(liveStatus);
      }
      if (activePoll !== poll) return;
      if (state.status?.jobId === jobAtStart && wasRunning && !isRunning() && subpage()) {
        if (state.selected) state.selected = findEntry(state.selected.path) || state.selected;
        render();
        if (state.detailOpen && state.autoRead && state.viewer.status === 'idle') void loadViewer();
      }
      pollFailures = 0;
    } catch (error) {
      if (activePoll !== poll) return;
      if (++pollFailures > 3) {
        showError(error);
        return;
      }
    } finally {
      if (activePoll === poll) activePoll = null;
    }
    if (state.status?.state === 'running') schedulePoll(pollFailures ? 1600 : 800);
    else if (state.status?.state === 'completed') schedulePoll(pollFailures ? 3000 : 1500);
  }

  async function onScanFinished() {
    state.cancelling = false;
    updateScanChip();
    if (state.view === 'home') {
      await loadHome({ force: true, fromPoll: true });
      schedulePoll(1500);
      return;
    }
    if (state.view === 'browse') {
      if (state.browse.mode === 'directory' && !state.browse.dirPath) state.browse.dirPath = defaultBrowseRoot();
      await loadBrowse({ silent: false });
    } else if (state.view === 'analysis') {
      if (!withinPath(state.analysis.path, state.status?.rootPath || '/')) state.analysis.path = state.status?.rootPath || '/';
      state.analysis.revision = null;
      await loadAnalysis({ silent: false });
    } else if (state.view === 'trash') {
      state.trash.loaded = false;
      await loadTrash();
    }
    schedulePoll(1500);
  }

  async function loadBrowse(opts = {}) {
    if (!state.status?.jobId) {
      state.browse.loading = false;
      state.browse.error = '当前没有可用的扫描结果。';
      updateBrowseResults();
      return;
    }
    const seq = ++browseSeq;
    const b = state.browse;
    if (!opts.silent) {
      b.loading = true;
      b.error = '';
      updateBrowseResults();
    }
    try {
      const args = {
        jobId: state.status.jobId, mode: b.mode, sortBy: b.sortBy, reverse: b.reverse,
        foldersFirst: b.mode === 'directory', offset: b.offset, limit: PAGE_SIZE
      };
      if (b.mode === 'directory') args.directoryPath = b.dirPath;
      if (b.mode === 'category') { args.category = b.category; args.extension = b.extension; }
      if (b.mode === 'search') args.query = b.query;
      const data = await invoke('ui.scan.files', args);
      if (seq !== browseSeq) return;
      state.status = data.status;
      if (state.status?.rootPath) state.rootPath = state.status.rootPath;
      if (!isRunning()) { state.cancelling = false; state.starting = false; }
      b.types = data.types || [];
      b.items = data.items || [];
      if (state.selection.active) {
        const visible = new Set(b.items.map(item => item.path));
        state.selection.paths = state.selection.paths.filter(pathname => visible.has(pathname));
        if (!state.selection.paths.length) state.selection.active = false;
      }
      b.total = data.total || 0;
      b.offset = data.offset || 0;
      b.more = data.nextOffset !== null && data.nextOffset !== undefined;
      b.listing = data.listing || 'listed';
      b.partial = Boolean(data.partial);
      b.cleanup = data.cleanup || null;
      b.loading = false;
      b.error = '';
      updateScanChip();
      updateBrowseResults();
      maybeAutoGenerateNotes();
      if (isRunning()) schedulePoll(800);
      else if (state.status?.state === 'completed') schedulePoll(1500);
    } catch (error) {
      if (seq !== browseSeq) return;
      b.loading = false;
      if (isRunning() && b.mode === 'directory') {
        b.items = [];
        b.total = 0;
        b.more = false;
        b.error = '';
        b.loading = true;
        updateBrowseResults();
        return;
      }
      if (!opts.fallback && state.status?.state !== 'failed' && b.mode === 'directory' && b.dirPath !== (state.status?.rootPath || '/')) {
        b.dirPath = state.status?.rootPath || '/';
        b.offset = 0;
        return loadBrowse({ ...opts, fallback: true });
      }
      b.error = error instanceof Error ? error.message : String(error);
      b.items = [];
      b.total = 0;
      b.more = false;
      updateBrowseResults();
    }
  }

  function updateAnalysisLoadingDom() {
    const results = document.getElementById('analysis-results');
    if (results) {
      results.setAttribute('aria-busy', String(state.analysis.loading));
      refreshFileTable(results, analysisResultsHtml());
    }
    const top = document.getElementById('analysis-top');
    if (top) top.innerHTML = analysisSummaryHtml();
    const map = document.getElementById('analysis-map');
    if (map) map.innerHTML = treemapHtml();
    const crumbs = document.getElementById('analysis-crumbs');
    if (crumbs) crumbs.innerHTML = analysisCrumbsHtml();
  }

  async function loadAnalysis(opts = {}) {
    if (!state.status?.jobId) {
      state.analysis.loading = false;
      state.analysis.error = '当前没有可用的扫描结果。';
      updateAnalysisDom();
      return;
    }
    const seq = ++analysisSeq;
    const a = state.analysis;
    if (!opts.silent) {
      a.loading = true;
      a.error = '';
      updateAnalysisDom();
    }
    try {
      const data = await invoke('ui.scan.view', {
        jobId: state.status.jobId, directoryPath: a.path, sortBy: 'size',
        offset: a.offset, limit: PAGE_SIZE, revision: a.revision
      });
      if (seq !== analysisSeq) return;
      if (data.status) {
        state.status = data.status;
        if (state.status?.rootPath) state.rootPath = state.status.rootPath;
        if (!isRunning()) { state.cancelling = false; state.starting = false; }
      }
      a.revision = data.revision;
      a.listing = data.listing || a.listing;
      a.loading = false;
      if (data.list) {
        a.items = data.list.items || [];
        a.total = data.list.total || 0;
        a.offset = data.list.offset || 0;
        a.more = data.list.nextOffset !== null && data.list.nextOffset !== undefined;
        a.overview = data.overview || null;
      }
      a.error = '';
      updateScanChip();
      if (data.list || !opts.live) updateAnalysisDom();
      maybeAutoGenerateNotes();
      if (isRunning()) schedulePoll(800);
    } catch (error) {
      if (seq !== analysisSeq) return;
      a.loading = false;
      if (isRunning()) {
        a.loading = true;
        a.error = '';
        updateAnalysisDom();
        return;
      }
      if (!opts.fallback && state.status?.state !== 'failed' && a.path !== (state.status?.rootPath || '/')) {
        a.path = state.status?.rootPath || '/';
        a.offset = 0;
        a.revision = null;
        return loadAnalysis({ ...opts, fallback: true });
      }
      a.error = error instanceof Error ? error.message : String(error);
      a.items = [];
      a.total = 0;
      a.more = false;
      updateAnalysisDom();
    }
  }

  async function loadTrash() {
    if (!canManage()) {
      state.trash.loading = false;
      state.trash.error = '';
      if (state.view === 'trash') renderPage();
      return;
    }
    const job = state.status.jobId;
    state.trash.loading = true;
    state.trash.error = '';
    if (state.view === 'trash') renderPage();
    try {
      const data = await invoke('ui.trash.list', { jobId: job });
      if (state.status?.jobId !== job) return;
      state.trash.items = data.items || [];
      state.trash.loaded = true;
      if (state.trashSelection.active) {
        const visible = new Set(state.trash.items.map(item => item.id));
        state.trashSelection.ids = state.trashSelection.ids.filter(id => visible.has(id));
        if (!state.trashSelection.ids.length) state.trashSelection.active = false;
      }
    } catch (error) {
      if (state.status?.jobId !== job) return;
      state.trash.error = error instanceof Error ? error.message : String(error);
      state.trash.loaded = true;
    } finally {
      if (state.status?.jobId === job) {
        state.trash.loading = false;
        if (state.view === 'trash') renderPage();
      }
    }
  }

  function renderPage() {
    const node = document.getElementById('page-content');
    if (node) node.innerHTML = pageHtml();
    updateScanChip();
  }

  const CHAT_TOOL_LABELS = {
    space_storage_overview: '查看空间概览',
    space_browse_files: '浏览/搜索文件',
    space_list_directory: '查看目录', space_search_files: '搜索文件',
    space_read_text: '读取文本', space_scan_status: '查看扫描状态',
    space_trash_list: '查看回收站',
    space_trash_paths: '移入回收站',
    space_create_entry: '新建文件/文件夹',
    space_rename_entry: '重命名',
    space_move_entry: '移动',
    space_restore_trash: '恢复回收站项目',
    space_clean_cleanup: '批量移入回收站',
    space_propose_delete: '提交删除确认'
  };

  function chatToolLabel(name) { return CHAT_TOOL_LABELS[name] || name; }

  function chatToolArg(call) {
    const args = call?.arguments || {};
    if (Array.isArray(args.paths)) return `${args.paths.length} 项`;
    if (args.path && args.destinationPath) return `${args.path} → ${args.destinationPath}`;
    if (args.parentPath && args.name) return `${args.parentPath}/${args.name}`;
    if (args.path) return String(args.path);
    if (args.directoryPath) return String(args.directoryPath);
    if (args.query) return `“${args.query}”`;
    if (args.mode) return String(args.mode);
    if (args.id) return String(args.id);
    return '';
  }

  function chatToolResult(name, output) {
    if (output?.error) return `失败：${output.error}`;
    if (name === 'space_trash_paths') {
      const done = Array.isArray(output?.done) ? output.done.length : 0;
      const failed = Array.isArray(output?.failures) ? output.failures.length : 0;
      return `已移入回收站 ${done} 项${failed ? `，${failed} 项失败` : ''}`;
    }
    if (name === 'space_clean_cleanup') {
      const done = Array.isArray(output?.done) ? output.done.length : 0;
      const failed = Array.isArray(output?.failures) ? output.failures.length : 0;
      return `已移入回收站 ${done} 项${failed ? `，${failed} 项失败` : ''}`;
    }
    if (name === 'space_storage_overview') {
      if (output?.counts) return `统计 ${formatCount(output.counts.files || 0)} 个文件，${formatBytes(output.counts.totalBytes || 0)}${output.counts.emptyDirs ? `，空目录 ${formatCount(output.counts.emptyDirs)} 个` : ''}`;
      return `共 ${formatCount(output?.total || 0)} 项`;
    }
    if (name === 'space_browse_files' || name === 'space_list_directory' || name === 'space_search_files') {
      const cleanup = output?.cleanup ? `，可清理项 ${formatCount(output.cleanup.count || 0)} 项` : '';
      return `共 ${formatCount(output?.total || 0)} 项，返回 ${(output?.items || []).length} 项${cleanup}`;
    }
    if (name === 'space_read_text') return `读取 ${String(output?.text || '').length} 字符`;
    if (name === 'space_scan_status') return output?.loaded ? `扫描状态：${output.state || '未知'}` : '尚未建立扫描索引';
    if (name === 'space_trash_list') return `回收站共 ${formatCount(output?.total || 0)} 项，返回 ${(output?.items || []).length} 项`;
    if (name === 'space_create_entry') return `已新建：${output?.path || ''}`;
    if (name === 'space_rename_entry' || name === 'space_move_entry') return `${output?.from || ''} → ${output?.to || ''}`;
    if (name === 'space_restore_trash') return `已恢复：${output?.originalPath || output?.id || ''}`;
    if (name === 'space_propose_delete') {
      if (output?.confirmed) {
        const done = Array.isArray(output?.done) ? output.done.length : 0;
        const failed = Array.isArray(output?.failures) ? output.failures.length : 0;
        return `已确认并进入执行模式：移入回收站 ${done} 项${failed ? `，${failed} 项失败` : ''}`;
      }
      return output?.message || '用户未确认删除';
    }
    if (output?.total !== undefined) return `共 ${formatCount(output.total)} 项，返回 ${(output.items || []).length} 项`;
    return '完成';
  }

  function chatToolAction(name) {
    if (name === 'space_storage_overview') return '正在查看空间概览';
    if (name === 'space_browse_files') return '正在浏览/搜索文件';
    if (name === 'space_list_directory') return '正在查看目录';
    if (name === 'space_search_files') return '正在搜索文件';
    if (name === 'space_read_text') return '正在读取文本';
    if (name === 'space_scan_status') return '正在查看扫描状态';
    if (name === 'space_trash_list') return '正在查看回收站';
    if (name === 'space_trash_paths') return '正在移入回收站';
    if (name === 'space_create_entry') return '正在新建';
    if (name === 'space_rename_entry') return '正在重命名';
    if (name === 'space_move_entry') return '正在移动';
    if (name === 'space_restore_trash') return '正在恢复回收站项目';
    if (name === 'space_clean_cleanup') return '正在批量移入回收站';
    if (name === 'space_propose_delete') return '正在提交删除确认';
    return '正在调用工具';
  }

  function formatChatDuration(value) {
    const total = Math.max(1, Math.round((Number(value) || 0) / 1000));
    if (total < 60) return `${total}s`;
    const minutes = Math.floor(total / 60);
    if (minutes < 60) return `${minutes}:${pad2(total % 60)}`;
    return `${Math.floor(minutes / 60)}:${pad2(minutes % 60)}:${pad2(total % 60)}`;
  }

  function formatChatClock(value) {
    const date = new Date(Number(value) || 0);
    if (!Number(value) || Number.isNaN(date.getTime())) return '';
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function chatCleanContent(value) {
    let text = String(value || '').replace(/\r\n/g, '\n');
    text = text.replace(/```(?:json)?\s*\{[\s\S]*?"items"[\s\S]*?\}\s*```/gi, '').trim();
    if (/^\{[\s\S]*"items"[\s\S]*\}$/.test(text)) text = '';
    return text;
  }

  function formatChatToolDetail(value) {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value.slice(0, 4000);
    try { return JSON.stringify(value, null, 2).slice(0, 4000); }
    catch { return String(value).slice(0, 4000); }
  }

  function copyChatText(text) {
    const value = String(text || '');
    if (!value) return;
    const done = () => notify('已复制');
    const fallback = () => {
      try {
        const area = document.createElement('textarea');
        area.value = value;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand?.('copy');
        area.remove();
        if (ok) done();
      } catch { /* 剪贴板不可用时保持静默 */ }
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(value).then(done).catch(fallback);
    else fallback();
  }

  function chatUsageText(task, label) {
    const parts = [];
    if (label) {
      if (label === '已完成') parts.push(`已完成 ${formatChatDuration(task.durationMs)}`);
      else parts.push(`${label}${task.durationMs ? ` ${formatChatDuration(task.durationMs)}` : ''}`);
    }
    const input = Number(task.usage?.input) || 0;
    const output = Number(task.usage?.output) || 0;
    if (input) parts.push(`↑${formatCount(input)}`);
    if (output) parts.push(`↓${formatCount(output)}`);
    return parts.join(' · ');
  }

  function closeChatReasoning(task) {
    for (const step of task.steps || []) {
      if (step.kind === 'reasoning' && !step.endedAt) {
        step.endedAt = Date.now();
        step.durationMs = Math.max(0, step.endedAt - (step.startedAt || step.endedAt));
      }
    }
  }

  function finishChatTask(task, state) {
    closeChatReasoning(task);
    for (const step of task.steps || []) {
      if (step.kind !== 'tools') continue;
      for (const tool of step.items || []) {
        if (tool.status === 'running' || tool.status === 'pending') {
          tool.status = state === 'error' ? 'error' : 'stopped';
          tool.statusText = state === 'stopped' ? '已停止' : '';
        }
      }
    }
    task.live = false;
    task.taskState = state;
    task.phase = '';
    task.waitText = '';
    task.durationMs = Math.max(0, Date.now() - (task.startedAt || Date.now()));
    task.meta = chatUsageText(task, state === 'done' ? '已完成' : state === 'stopped' ? '已停止' : '执行失败');
  }

  function settleChatTaskText(task, textSteps, finalText) {
    for (const step of textSteps || []) {
      const index = task.steps.indexOf(step);
      if (index >= 0) task.steps.splice(index, 1);
    }
    if (typeof finalText === 'string' && finalText) {
      task.finalContent = finalText;
      task.content = finalText;
    }
  }

  function chatThinkingHtml(step, taskIndex, stepIndex, live) {
    const active = Boolean(live && !step.endedAt);
    const open = step.open !== false;
    const elapsed = active ? Math.max(0, Date.now() - (step.startedAt || Date.now())) : (Number(step.durationMs) || (step.endedAt && step.startedAt ? step.endedAt - step.startedAt : 0));
    return `<div class="chat-thinking ${active ? 'running' : 'done'}">
      <button type="button" class="chat-thinking-head" data-action="chat-thinking-toggle" data-message-index="${taskIndex}" data-step-index="${stepIndex}" aria-expanded="${open}">
        <span class="chat-thinking-icon">${icon('thought')}</span>
        <span class="chat-thinking-state${active ? ' chat-shimmer' : ''}">${active ? '思考中' : '思考完成'}</span>
        <span class="chat-thinking-time">${formatChatDuration(elapsed)}</span>
        <span class="chat-thinking-chevron">${icon('chevronRight')}</span>
      </button>
      ${open ? `<div class="chat-thinking-body" data-chat-scroll="thinking-${taskIndex}-${stepIndex}"><pre>${esc(step.text || '')}</pre></div>` : ''}
    </div>`;
  }

  function chatToolRowHtml(tool, taskIndex, stepIndex, toolIndex) {
    const open = tool.open === true;
    const running = tool.status === 'running' || tool.status === 'pending';
    const summary = running ? (tool.statusText || chatToolAction(tool.name)) : (tool.result || (tool.status === 'stopped' ? '已停止' : tool.status === 'error' ? '执行失败' : ''));
    return `<div class="chat-tool-item ${tool.status || ''}">
      <button type="button" class="chat-tool-row" data-action="chat-tool-toggle" data-message-index="${taskIndex}" data-step-index="${stepIndex}" data-tool-index="${toolIndex}" aria-expanded="${open}">
        <span class="chat-tool-label">${esc(tool.label || chatToolLabel(tool.name))}</span>
        <small>${esc(summary)}</small>
        <span class="chat-tool-chevron">${icon('chevronRight')}</span>
      </button>
      ${open ? `<div class="chat-tool-detail">
        <div class="chat-tool-detail-block"><span class="chat-tool-detail-label">指令</span><pre data-chat-scroll="tool-args-${taskIndex}-${stepIndex}-${toolIndex}">${esc(tool.argsDetail || tool.arg || '—')}</pre></div>
        <div class="chat-tool-detail-block"><span class="chat-tool-detail-label">执行结果</span><pre data-chat-scroll="tool-result-${taskIndex}-${stepIndex}-${toolIndex}">${esc(tool.resultDetail || summary || '—')}</pre></div>
      </div>` : ''}
    </div>`;
  }

  function chatToolGroupHtml(step, taskIndex, stepIndex, live) {
    const items = Array.isArray(step.items) ? step.items : [];
    if (!items.length) return '';
    const runningTool = items.find(tool => tool.status === 'running' || tool.status === 'pending');
    const running = Boolean(runningTool);
    const open = step.open === true;
    const stateText = runningTool ? (runningTool.statusText || chatToolAction(runningTool.name)) : '';
    return `<div class="chat-tool-group ${running ? 'running' : ''}">
      <button type="button" class="chat-tool-group-head" data-action="chat-tool-group-toggle" data-message-index="${taskIndex}" data-step-index="${stepIndex}" aria-expanded="${open}">
        <span class="chat-tool-group-icon">${icon('tool')}</span>
        <span class="chat-tool-group-title${running ? ' chat-shimmer' : ''}">${items.length} 次工具调用</span>
        ${stateText ? `<span class="chat-tool-group-state">${esc(stateText)}</span>` : ''}
        <span class="chat-tool-group-chevron">${icon('chevronRight')}</span>
      </button>
      ${open ? `<div class="chat-tool-list">${items.map((tool, toolIndex) => chatToolRowHtml(tool, taskIndex, stepIndex, toolIndex)).join('')}</div>` : ''}
    </div>`;
  }

  function chatTaskHtml(item, index) {
    const steps = Array.isArray(item.steps) ? item.steps : [];
    const rendered = [];
    for (let stepIndex = 0; stepIndex < steps.length; stepIndex += 1) {
      const step = steps[stepIndex];
      if (step.kind === 'reasoning' && String(step.text || '').trim()) rendered.push(chatThinkingHtml(step, index, stepIndex, item.live));
      else if (step.kind === 'tools' && step.items?.length) rendered.push(chatToolGroupHtml(step, index, stepIndex, item.live));
      else if (step.kind === 'text') {
        const text = chatCleanContent(step.text || '');
        if (text) rendered.push(`<div class="chat-process-text"><div class="chat-text">${chatTextHtml(text)}</div></div>`);
      }
    }
    const waitVisible = Boolean(item.live && ['waiting', 'preparing', 'retry', 'keySwitch'].includes(item.phase));
    if (waitVisible) rendered.push(`<div class="chat-wait"><span class="chat-wait-text chat-shimmer">${esc(item.waitText || '正在等待模型响应')}</span><span class="chat-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>`);
    const finalText = chatCleanContent(item.finalContent || item.content || '');
    const hasFinal = Boolean(finalText);
    const expandable = rendered.length > 0 || Boolean(item.live) || item.taskState === 'error' || item.taskState === 'stopped';
    const defaultExpanded = Boolean(item.live || ['stopped', 'error'].includes(item.taskState));
    const expanded = expandable && (typeof item.expanded === 'boolean' ? item.expanded : defaultExpanded);
    const headLabel = item.live ? '执行中' : item.taskState === 'stopped' ? '已停止' : item.taskState === 'error' ? '执行失败' : `已完成 ${formatChatDuration(item.durationMs)}`;
    const parts = [];
    if (expandable) {
      parts.push(`<button type="button" class="chat-task-head${item.live ? ' running' : ''}" data-action="chat-task-toggle" data-message-index="${index}" aria-expanded="${expanded}">
        <span class="chat-task-chevron">${icon('chevronRight')}</span>
        <span class="chat-task-head-state${item.live ? ' chat-shimmer' : ''}">${esc(headLabel)}</span>
      </button>`);
      if (expanded && rendered.length) parts.push(`<div class="chat-task-body">${rendered.join('')}</div>`);
    }
    if (hasFinal) parts.push(`<div class="chat-final"><div class="chat-text">${chatTextHtml(finalText)}</div></div>`);
    if (item.meta || hasFinal) {
      parts.push(`<div class="chat-message-meta">${item.meta ? `<span>${esc(item.meta)}</span>` : ''}${hasFinal ? `<button type="button" class="chat-copy-btn" data-action="chat-copy" data-message-index="${index}" aria-label="复制回复">${icon('copy')}<span>复制</span></button>` : ''}</div>`);
    }
    return `<div class="chat-assistant-item${expandable ? ' chat-task-item' : ''}">${parts.join('')}</div>`;
  }

  function chatCheckpointMenuHtml(index, checkpoint) {
    const opsCount = Array.isArray(checkpoint?.ops) ? checkpoint.ops.length : 0;
    const locked = Boolean(state.chat.busy || state.chat.checkpointBusy);
    return `<div class="chat-checkpoint-menu" role="menu" aria-label="检查点与撤销">
      <button type="button" class="chat-checkpoint-action" role="menuitem" data-action="chat-checkpoint-apply" data-message-index="${index}" data-checkpoint-action="restore-all" ${locked ? 'disabled' : ''}>
        <strong>恢复文件与对话</strong><small>回到这条消息之前，并删除之后的对话，原提问放回输入框</small>
      </button>
      <button type="button" class="chat-checkpoint-action" role="menuitem" data-action="chat-checkpoint-apply" data-message-index="${index}" data-checkpoint-action="restore-chat" ${locked ? 'disabled' : ''}>
        <strong>仅恢复对话</strong><small>删除这条消息及之后的对话，保留文件当前状态</small>
      </button>
      <button type="button" class="chat-checkpoint-action" role="menuitem" data-action="chat-checkpoint-apply" data-message-index="${index}" data-checkpoint-action="restore-files" ${locked || !opsCount ? 'disabled' : ''}>
        <strong>仅恢复文件</strong><small>${opsCount ? `撤销这条消息及之后 AI 的 ${opsCount} 项文件操作，不改对话` : '这条消息之后还没有可撤销的文件操作'}</small>
      </button>
    </div>`;
  }

  function chatUserHtml(item, index) {
    const time = formatChatClock(item.createdAt);
    const locked = Boolean(state.chat.busy || state.chat.checkpointBusy);
    const menuOpen = state.chat.checkpointMenu === index;
    const cp = item.checkpoint;
    const opsCount = Array.isArray(cp?.ops) ? cp.ops.length : 0;
    return `<div class="chat-user-item" data-chat-message-index="${index}">
      <div class="chat-user-line">
        <button type="button" class="chat-checkpoint-toggle${menuOpen ? ' active' : ''}" data-action="chat-checkpoint-menu" data-message-index="${index}" aria-label="检查点与撤销" aria-expanded="${menuOpen}" title="检查点与撤销" ${locked ? 'disabled' : ''}>${icon('restore')}${opsCount ? `<span class="chat-checkpoint-count">${opsCount}</span>` : ''}</button>
        <div class="chat-user-bubble-wrap">
          <div class="chat-bubble user"><div class="chat-text">${esc(item.content || '')}</div></div>
          <div class="chat-user-meta">${time ? `<span>${esc(time)}</span>` : ''}${cp?.revertedAt ? '<span class="chat-checkpoint-reverted">已恢复文件</span>' : ''}<button type="button" class="chat-copy-btn" data-action="chat-copy" data-message-index="${index}" aria-label="复制消息">${icon('copy')}<span>复制</span></button></div>
        </div>
      </div>
      ${menuOpen ? chatCheckpointMenuHtml(index, cp) : ''}
    </div>`;
  }

  function chatMessageHtml(item, index) {
    if (item.role === 'user') return chatUserHtml(item, index);
    if (item.task) return chatTaskHtml(item, index);
    return chatBubbleHtml(item);
  }

  function recordCheckpointOp(checkpoint, op) {
    if (!checkpoint || !op || typeof op !== 'object') return;
    if (!Array.isArray(checkpoint.ops)) checkpoint.ops = [];
    if (checkpoint.ops.length >= 200) checkpoint.ops.splice(0, checkpoint.ops.length - 199);
    checkpoint.ops.push(op);
    scheduleChatPersist();
  }

  function checkpointUserOrdinal(messages, index) {
    let count = 0;
    for (let i = 0; i <= index && i < messages.length; i += 1) if (messages[i]?.role === 'user') count += 1;
    return count;
  }

  async function undoCheckpointOp(op) {
    const jobId = state.status?.jobId;
    if (!jobId) throw new Error('当前没有可用的扫描结果。');
    if (op.kind === 'trash') {
      let trashId = typeof op.trashId === 'string' ? op.trashId : '';
      if (!trashId) {
        const data = await invoke('ui.trash.list', {});
        const match = (data?.items || [])
          .filter(item => item.originalPath === op.path)
          .sort((left, right) => (Number(right.deletedAt) || 0) - (Number(left.deletedAt) || 0))[0];
        trashId = match?.id || '';
      }
      if (!trashId) throw new Error('回收站中找不到对应项目，可能已被永久删除。');
      const restored = await invoke('ui.trash.restore', { jobId, id: trashId });
      await refreshDirectoriesForPaths(jobId, [op.path]);
      return restored?.originalPath || op.path;
    }
    if (op.kind === 'create') {
      await invoke('ui.files.trash', { jobId, path: op.path });
      await refreshDirectoriesForPaths(jobId, [op.path]);
      return op.path;
    }
    if (op.kind === 'rename') {
      const from = String(op.from || '');
      const slash = from.lastIndexOf('/');
      const name = slash >= 0 ? from.slice(slash + 1) : from;
      if (!op.to || !name) throw new Error('检查点重命名信息不完整。');
      await invoke('ui.files.rename', { jobId, path: op.to, name });
      await refreshDirectoriesForPaths(jobId, [op.from, op.to]);
      return op.from;
    }
    if (op.kind === 'move') {
      if (!op.from || !op.to) throw new Error('检查点移动信息不完整。');
      await invoke('ui.files.move', { jobId, path: op.to, destinationPath: op.from });
      await refreshDirectoriesForPaths(jobId, [op.from, op.to]);
      return op.from;
    }
    if (op.kind === 'restore') {
      if (!op.originalPath) throw new Error('检查点恢复信息不完整。');
      await invoke('ui.files.trash', { jobId, path: op.originalPath });
      await refreshDirectoriesForPaths(jobId, [op.originalPath]);
      return op.originalPath;
    }
    throw new Error('不支持的检查点操作。');
  }

  async function revertCheckpointFiles(messages, fromIndex) {
    const entries = [];
    for (let i = fromIndex; i < messages.length; i += 1) {
      const cp = messages[i]?.checkpoint;
      if (cp && Array.isArray(cp.ops)) for (const op of cp.ops) entries.push({ cp, op });
    }
    const failures = [];
    let restored = 0;
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const { cp, op } = entries[i];
      try {
        await undoCheckpointOp(op);
        restored += 1;
        cp.revertedAt = Date.now();
        const index = cp.ops.indexOf(op);
        if (index >= 0) cp.ops.splice(index, 1);
      } catch (error) {
        failures.push({ path: op.path || op.from || op.originalPath || '', message: error instanceof Error ? error.message : String(error) });
      }
    }
    return { restored, failures };
  }

  function truncateChatFrom(index) {
    const c = state.chat;
    const target = c.messages[index];
    if (!target) return '';
    const targetOrdinal = checkpointUserOrdinal(c.messages, index);
    let totalUsers = 0;
    for (const item of c.messages) if (item?.role === 'user') totalUsers += 1;
    const history = Array.isArray(c.history) ? c.history : [];
    const historyUsers = history.filter(item => item?.role === 'user').length;
    const trimmed = Math.max(0, totalUsers - historyUsers);
    if (historyUsers === 0 || trimmed >= targetOrdinal) history.length = 0;
    else {
      const wanted = targetOrdinal - trimmed;
      let seen = 0;
      let cut = -1;
      for (let i = 0; i < history.length; i += 1) {
        if (history[i]?.role !== 'user') continue;
        seen += 1;
        if (seen === wanted) { cut = i; break; }
      }
      if (cut >= 0) history.splice(cut);
      else history.length = 0;
    }
    c.history = history;
    c.messages.splice(index);
    return target.content || '';
  }

  async function applyChatCheckpoint(index, mode) {
    const c = state.chat;
    const target = c.messages[index];
    if (!target || target.role !== 'user' || !['restore-all', 'restore-chat', 'restore-files'].includes(mode)) return;
    if (c.busy || c.checkpointBusy) { notify('请先停止当前回复再撤销'); return; }
    const restoreFiles = mode !== 'restore-chat';
    const restoreChat = mode !== 'restore-files';
    c.checkpointMenu = null;
    c.checkpointBusy = true;
    render();
    let report = null;
    try {
      if (restoreFiles) {
        report = await revertCheckpointFiles(c.messages, index);
        if (state.chat.deleteConfirm) settleChatDeleteConfirm({ confirmed: false, message: '已撤销文件操作，未执行删除。' });
      }
      if (restoreChat) {
        const draft = truncateChatFrom(index);
        c.draft = draft;
        c.scrollToEnd = true;
        c.atBottom = true;
        c.showJumpBottom = false;
        c.error = '';
        state.pendingFocus = state.view === 'chat' ? 'chat-input' : null;
      }
      c.checkpointBusy = false;
      persistChatState();
      render();
      if (report?.failures?.length) {
        const first = report.failures[0];
        notify(`已撤销 ${report.restored} 项文件改动，${report.failures.length} 项未能恢复：${first.path || first.message}`);
      } else if (report && report.restored) {
        notify(`已撤销 ${report.restored} 项文件改动${restoreChat ? '，并恢复对话' : ''}`);
      } else if (restoreChat) {
        notify('已删除这条消息及之后的对话，原提问已填回输入框');
      } else {
        notify('这条消息之后没有可撤销的文件改动');
      }
    } finally {
      c.checkpointBusy = false;
    }
  }

  function chatUserMarkersHtml() {
    const users = (state.chat.messages || [])
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => item.role === 'user' && String(item.content || '').trim());
    if (!users.length) return '';
    return `<nav class="chat-user-markers" aria-label="用户消息快捷定位">${users.map(({ item, index }, order) => {
      const preview = String(item.content || '').replace(/\s+/g, ' ').trim();
      const short = preview.length > 36 ? `${preview.slice(0, 36)}…` : preview;
      return `<button type="button" class="chat-user-marker" data-action="chat-user-marker" data-message-index="${index}" aria-label="定位到第 ${order + 1} 条用户消息：${esc(short)}" title="第 ${order + 1} 条用户消息：${esc(short)}"><span aria-hidden="true"></span></button>`;
    }).join('')}</nav>`;
  }

  function syncChatJumpButton() {
    const button = app.querySelector('.chat-jump-bottom');
    if (!button) return;
    const visible = Boolean(state.chat.showJumpBottom);
    button.classList?.toggle?.('visible', visible);
    button.setAttribute?.('aria-hidden', visible ? 'false' : 'true');
    button.tabIndex = visible ? 0 : -1;
  }

  function syncChatScrollState(box) {
    if (!box) return;
    const max = Math.max(0, Number(box.scrollHeight || 0) - Number(box.clientHeight || 0));
    const top = Math.max(0, Number(box.scrollTop) || 0);
    const atBottom = max <= 0 || max - top <= 12;
    state.chat.atBottom = atBottom;
    state.chat.showJumpBottom = !atBottom && max > 12;
    syncChatJumpButton();
  }

  function scrollChatToBottom() {
    const c = state.chat;
    c.scrollToEnd = false;
    c.atBottom = true;
    c.showJumpBottom = false;
    const box = app.querySelector('.chat-body');
    if (box) {
      const max = Math.max(0, Number(box.scrollHeight || 0) - Number(box.clientHeight || 0));
      box.scrollTop = max;
      syncChatScrollState(box);
    } else syncChatJumpButton();
  }

  function scrollChatToUserMessage(index) {
    const box = app.querySelector('.chat-body');
    if (!box) return;
    const targetIndex = Number(index);
    if (!Number.isFinite(targetIndex)) return;
    const node = box.querySelector?.(`[data-chat-message-index="${targetIndex}"]`);
    if (!node) return;
    const boxRect = box.getBoundingClientRect?.();
    const nodeRect = node.getBoundingClientRect?.();
    let top = 0;
    if (boxRect && nodeRect && Number.isFinite(nodeRect.top) && Number.isFinite(boxRect.top)) {
      top = (Number(box.scrollTop) || 0) + (nodeRect.top - boxRect.top) - 10;
    } else if (Number.isFinite(node.offsetTop)) {
      top = node.offsetTop - 10;
    }
    const max = Math.max(0, Number(box.scrollHeight || 0) - Number(box.clientHeight || 0));
    box.scrollTop = Math.max(0, Math.min(max, top));
    syncChatScrollState(box);
  }

  function scheduleChatRender() {
    if (chatStreamTimer) return;
    chatStreamTimer = window.setTimeout(() => {
      chatStreamTimer = null;
      if (state.chat.atBottom) state.chat.scrollToEnd = true;
      render();
    }, 80);
  }

  function emptyChatSession() {
    const now = Date.now();
    return {
      id: `chat-${now}-${Math.random().toString(36).slice(2, 6)}`, title: 'AI 对话',
      messages: [], history: [], draft: '', mode: 'readonly',
      usage: { input: 0, output: 0 }, createdAt: now, updatedAt: now
    };
  }

  function chatTitleFromText(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    return clean ? clean.slice(0, 26) : 'AI 对话';
  }

  function applyChatSession(session) {
    const c = state.chat;
    cancelChatPermission();
    settleChatDeleteConfirm({ confirmed: false, message: '会话已切换，未执行删除。' });
    c.currentId = session.id;
    c.messages = Array.isArray(session.messages) ? session.messages : [];
    c.history = Array.isArray(session.history) ? session.history : [];
    c.draft = typeof session.draft === 'string' ? session.draft : '';
    c.mode = session.mode === 'execute' ? 'execute' : 'readonly';
    c.usage = { input: Number(session.usage?.input) || 0, output: Number(session.usage?.output) || 0 };
    c.error = '';
    c.busy = false;
    c.stopRequested = false;
    c.activeHandleId = '';
    c.deleteConfirm = null;
    c.checkpointMenu = null;
    c.checkpointBusy = false;
    c.scrollToEnd = true;
    c.atBottom = true;
    c.showJumpBottom = false;
    c.historyOpen = false;
  }

  function ensureChatSession() {
    const c = state.chat;
    if (!Array.isArray(c.sessions)) c.sessions = [];
    if (!c.sessions.length) {
      const session = emptyChatSession();
      c.sessions = [session];
      applyChatSession(session);
      return;
    }
    if (!c.sessions.some(session => session.id === c.currentId)) applyChatSession(c.sessions[0]);
  }

  function persistChatState() {
    const c = state.chat;
    if (!Array.isArray(c.sessions)) c.sessions = [];
    const entry = c.sessions.find(session => session.id === c.currentId);
    if (entry) {
      entry.messages = c.messages.filter(item => !item.live).map(item => {
        if (item.task) {
          return {
            role: 'assistant', task: true, content: item.finalContent || item.content || '',
            finalContent: item.finalContent || item.content || '', steps: item.steps || [],
            taskState: item.taskState || 'done', startedAt: item.startedAt, durationMs: item.durationMs || 0,
            usage: item.usage || null, expanded: typeof item.expanded === 'boolean' ? item.expanded : null,
            meta: item.meta || ''
          };
        }
        const copy = { role: item.role, content: item.content || '' };
        if (item.createdAt) copy.createdAt = item.createdAt;
        if (item.reasoning) copy.reasoning = item.reasoning;
        if (item.tools?.length) copy.tools = item.tools;
        if (item.meta) copy.meta = item.meta;
        if (item.status) copy.status = item.status;
        if (item.isError) copy.isError = true;
        if (item.checkpoint && typeof item.checkpoint === 'object') {
          copy.checkpoint = {
            id: typeof item.checkpoint.id === 'string' ? item.checkpoint.id : '',
            ops: Array.isArray(item.checkpoint.ops)
              ? item.checkpoint.ops.map(op => ({ ...op })).slice(-200)
              : []
          };
          if (item.checkpoint.revertedAt) copy.checkpoint.revertedAt = item.checkpoint.revertedAt;
        }
        return copy;
      });
      entry.history = c.history.slice(-40);
      entry.draft = c.draft;
      entry.mode = c.mode === 'execute' ? 'execute' : 'readonly';
      entry.usage = { ...c.usage };
      entry.updatedAt = Date.now();
      if (!entry.title || entry.title === 'AI 对话' || entry.title === '新对话') {
        const firstUser = [...c.messages].reverse().find(item => item.role === 'user');
        if (firstUser?.content) entry.title = chatTitleFromText(firstUser.content);
      }
    }
    const payload = { currentId: c.currentId, sessions: c.sessions.slice(0, 20) };
    try {
      window.localStorage?.setItem?.(CHAT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      try {
        const slim = c.sessions.slice(0, 10).map(session => ({
          ...session,
          messages: (session.messages || []).slice(-30),
          history: (session.history || []).slice(-10).map(item => ({ ...item, content: String(item.content || '').slice(0, 4000) }))
        }));
        window.localStorage?.setItem?.(CHAT_STORAGE_KEY, JSON.stringify({ currentId: c.currentId, sessions: slim }));
      } catch { /* 存储不可用或超出配额时保持页面缓存 */ }
    }
    void saveChatStateToHost(payload);
  }

  function saveChatStateToHost(payload) {
    if (!payload) return Promise.resolve();
    let snapshot;
    try {
      snapshot = JSON.parse(JSON.stringify(payload));
    } catch {
      return Promise.resolve();
    }
    chatHostSaveChain = chatHostSaveChain.then(async () => {
      try {
        await invoke('ui.chat.save', snapshot);
      } catch { /* 宿主不可用时 localStorage 仍保留一份页面缓存 */ }
    });
    return chatHostSaveChain;
  }

  function scheduleChatPersist() {
    if (chatPersistTimer) return;
    chatPersistTimer = window.setTimeout(() => { chatPersistTimer = null; persistChatState(); }, 300);
  }

  function normalizeChatSessions(rawSessions) {
    return (Array.isArray(rawSessions) ? rawSessions : [])
      .filter(session => session && typeof session.id === 'string')
      .map(session => ({
        id: session.id,
        title: typeof session.title === 'string' && session.title.trim() ? session.title : 'AI 对话',
        messages: Array.isArray(session.messages) ? session.messages : [],
        history: Array.isArray(session.history) ? session.history : [],
        draft: typeof session.draft === 'string' ? session.draft : '',
        mode: session.mode === 'execute' ? 'execute' : 'readonly',
        usage: { input: Number(session.usage?.input) || 0, output: Number(session.usage?.output) || 0 },
        createdAt: Number(session.createdAt) || Date.now(),
        updatedAt: Number(session.updatedAt) || Date.now()
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function applyChatHistoryData(data) {
    const sessions = normalizeChatSessions(data?.sessions);
    if (!sessions.length) return false;
    state.chat.sessions = sessions;
    const requested = typeof data?.currentId === 'string' ? data.currentId : '';
    const currentId = sessions.some(session => session.id === requested) ? requested : sessions[0].id;
    state.chat.currentId = currentId;
    applyChatSession(sessions.find(session => session.id === currentId));
    return true;
  }

  function loadLocalChatHistory() {
    try {
      const raw = window.localStorage?.getItem?.(CHAT_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function loadChatSessions(hostHistory, hostLoaded) {
    if (applyChatHistoryData(hostHistory)) return;
    const localHistory = loadLocalChatHistory();
    if (applyChatHistoryData(localHistory)) {
      if (hostLoaded) void saveChatStateToHost({ currentId: state.chat.currentId, sessions: state.chat.sessions.slice(0, 20) });
      return;
    }
    ensureChatSession();
  }

  function createNewChatSession() {
    const c = state.chat;
    if (c.busy) { notify('请先停止当前回复再新建对话'); return; }
    persistChatState();
    const session = emptyChatSession();
    c.sessions.unshift(session);
    c.sessions = c.sessions.slice(0, 20);
    applyChatSession(session);
    persistChatState();
    render();
  }

  function switchChatSession(id) {
    const c = state.chat;
    if (c.busy) { notify('请先停止当前回复再切换会话'); return; }
    if (!id || id === c.currentId) { c.historyOpen = false; render(); return; }
    persistChatState();
    const session = c.sessions.find(item => item.id === id);
    if (!session) return;
    applyChatSession(session);
    persistChatState();
    render();
  }

  function deleteChatSession(id) {
    const c = state.chat;
    if (c.busy) { notify('请先停止当前回复再删除会话'); return; }
    c.sessions = c.sessions.filter(session => session.id !== id);
    if (!c.sessions.length) c.sessions = [emptyChatSession()];
    if (!c.sessions.some(session => session.id === c.currentId)) applyChatSession(c.sessions[0]);
    persistChatState();
    render();
  }

  function inlineChatText(value) {
    return esc(value)
      .replace(/`([^`]+)`/g, '<code class="chat-inline-code">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s：:（(])((?:~|\/)[^\s，。；：、）)】]+)/g, '$1<code class="chat-inline-path">$2</code>');
  }

  function chatTextHtml(text) {
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    let html = '';
    let listType = '';
    const closeList = () => {
      if (!listType) return;
      html += listType === 'ol' ? '</ol>' : '</ul>';
      listType = '';
    };
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) { closeList(); continue; }
      const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
      const numbered = line.match(/^\s*\d+[.、)]\s+(.*)$/);
      if (bullet || numbered) {
        const type = bullet ? 'ul' : 'ol';
        if (listType !== type) {
          closeList();
          html += `<${type} class="chat-list">`;
          listType = type;
        }
        html += `<li>${inlineChatText((bullet || numbered)[1])}</li>`;
        continue;
      }
      closeList();
      const heading = trimmed.match(/^#{1,6}\s+(.*)$/);
      if (heading) html += `<p class="chat-heading">${inlineChatText(heading[1])}</p>`;
      else html += `<p>${inlineChatText(trimmed)}</p>`;
    }
    closeList();
    return html;
  }

  function chatBubbleHtml(item) {
    const role = item.role === 'user' ? 'user' : 'assistant';
    const parts = [];
    if (item.reasoning) parts.push(`<details class="chat-reasoning" ${item.live ? 'open' : ''}><summary>思考过程</summary><pre>${esc(item.reasoning)}</pre></details>`);
    if (item.tools?.length) {
      parts.push(`<div class="chat-tools">${item.tools.map(tool => `<div class="chat-tool ${tool.status || ''}"><span>${esc(tool.label)}</span><small>${esc([tool.arg, tool.result || tool.statusText || ''].filter(Boolean).join(' · '))}</small></div>`).join('')}</div>`);
    }
    let displayContent = String(item.content || '');
    if (role === 'assistant') {
      displayContent = displayContent
        .replace(/```(?:json)?\s*\{[\s\S]*?"items"[\s\S]*?\}\s*```/gi, '')
        .trim();
      if (/^\{[\s\S]*"items"[\s\S]*\}$/.test(displayContent)) displayContent = '';
    }
    if (displayContent) parts.push(`<div class="chat-text">${role === 'user' ? esc(displayContent) : chatTextHtml(displayContent)}</div>`);
    if (item.status) parts.push(`<div class="chat-live-status">${esc(item.status)}</div>`);
    if (item.meta) parts.push(`<div class="chat-message-meta">${esc(item.meta)}</div>`);
    return `<div class="chat-bubble ${role}${item.isError ? ' error' : ''}">${parts.join('')}</div>`;
  }

  const CHAT_BROWSE_MODES = ['directory', 'category', 'recent', 'large', 'hidden', 'empty', 'cache', 'search'];
  const CHAT_SORT_FIELDS = ['name', 'size', 'allocated', 'modified', 'type'];
  const CHAT_CATEGORIES = ['image', 'video', 'audio', 'document', 'archive', 'package'];

  const CHAT_TOOLS = [
    { type: 'custom', name: 'space_storage_overview', description: '只读获取空间概览：总量、分类统计、空目录数量与最近文件；传 directoryPath 时返回该目录按大小排序的直属项目。', inputSchema: { type: 'object', properties: { directoryPath: { type: 'string', description: '可选，容器内绝对目录路径' }, limit: { type: 'number', description: '目录概览最多项数，1-40' } } } },
    { type: 'custom', name: 'space_browse_files', description: '只读浏览或搜索已扫描文件；mode 支持 directory、category、recent、large、hidden、empty、cache、search。empty/cache 返回可清理项统计，使用 offset/limit 分页避免一次塞满上下文。', inputSchema: { type: 'object', properties: { mode: { type: 'string', enum: CHAT_BROWSE_MODES, description: '浏览模式，默认 directory' }, directoryPath: { type: 'string', description: 'directory 模式的容器内绝对路径' }, category: { type: 'string', enum: CHAT_CATEGORIES, description: 'category 模式的分类' }, extension: { type: 'string', description: '可选扩展名过滤，如 ZIP、APK' }, query: { type: 'string', description: 'search 模式的路径片段关键词' }, sortBy: { type: 'string', enum: CHAT_SORT_FIELDS, description: '排序字段' }, offset: { type: 'number', description: '分页偏移，默认 0' }, limit: { type: 'number', description: '每页数量，1-60，默认 30' } }, required: ['mode'] } },
    { type: 'custom', name: 'space_list_directory', description: '只读列出容器内某个目录的文件和文件夹，用于了解占用与结构。', inputSchema: { type: 'object', properties: { path: { type: 'string', description: '容器内绝对路径' }, offset: { type: 'number', description: '分页偏移，默认 0' }, limit: { type: 'number', description: '最多返回项数，1-80' } }, required: ['path'] } },
    { type: 'custom', name: 'space_search_files', description: '只读按名称或路径片段搜索已扫描文件，支持分页；更多筛选需求可用 space_browse_files。', inputSchema: { type: 'object', properties: { query: { type: 'string' }, offset: { type: 'number', description: '分页偏移，默认 0' }, limit: { type: 'number', description: '最多返回项数，1-60' } }, required: ['query'] } },
    { type: 'custom', name: 'space_read_text', description: '只读预览不超过 64 KiB 的小文本文件内容，用于判断用途。', inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
    { type: 'custom', name: 'space_scan_status', description: '只读查看当前扫描任务状态与索引进度。', inputSchema: { type: 'object', properties: {} } },
    { type: 'custom', name: 'space_trash_list', description: '只读查看回收站项目、原始路径与项目 ID，可用于分析或在执行模式恢复。', inputSchema: { type: 'object', properties: { limit: { type: 'number', description: '最多返回项数，1-100，默认 50' } } } }
  ];

  const CHAT_TRASH_TOOL = {
    type: 'custom', name: 'space_trash_paths',
    description: '把已扫描的文件或目录移入各自目录旁的隐藏回收站（可恢复，不会永久删除）。仅在执行模式下可用。',
    inputSchema: {
      type: 'object',
      properties: {
        paths: {
          type: 'array', items: { type: 'string' },
          description: '要移入回收站的容器内绝对路径列表，最多 60 项'
        }
      },
      required: ['paths']
    }
  };

  const CHAT_EXECUTE_TOOLS = [
    CHAT_TRASH_TOOL,
    { type: 'custom', name: 'space_create_entry', description: '执行模式：在扫描根目录内新建文件夹或空文本文件。', inputSchema: { type: 'object', properties: { parentPath: { type: 'string', description: '父目录容器内绝对路径' }, name: { type: 'string', description: '新项目名称，不能包含路径分隔符' }, kind: { type: 'string', enum: ['folder', 'file'], description: '默认 folder' } }, required: ['parentPath', 'name'] } },
    { type: 'custom', name: 'space_rename_entry', description: '执行模式：重命名扫描根目录内的文件或目录。', inputSchema: { type: 'object', properties: { path: { type: 'string' }, name: { type: 'string', description: '新名称，不能包含路径分隔符' } }, required: ['path', 'name'] } },
    { type: 'custom', name: 'space_move_entry', description: '执行模式：把文件或目录移动到扫描根目录内的完整目标路径。', inputSchema: { type: 'object', properties: { path: { type: 'string', description: '源文件或目录绝对路径' }, destinationPath: { type: 'string', description: '目标完整路径（含名称）' } }, required: ['path', 'destinationPath'] } },
    { type: 'custom', name: 'space_restore_trash', description: '执行模式：按回收站项目 ID 恢复到原路径。', inputSchema: { type: 'object', properties: { id: { type: 'string', description: '回收站项目 ID，可先调用 space_trash_list 获取' } }, required: ['id'] } },
    { type: 'custom', name: 'space_clean_cleanup', description: '执行模式：将当前扫描中全部可清理空目录或缓存目录移入回收站（可恢复，不永久删除）。仅用户明确要求批量清理时使用。', inputSchema: { type: 'object', properties: { mode: { type: 'string', enum: ['empty', 'cache'], description: 'empty 空目录，cache 缓存目录' } }, required: ['mode'] } }
  ];

  const CHAT_PROPOSE_DELETE_TOOL = {
    type: 'custom', name: 'space_propose_delete',
    description: '只读模式：在完成文件检索与用途分析后，向用户提交删除确认。必须提供要移入回收站的路径，并在 details 中给出每个文件的详情/作用说明。用户确认后页面会弹窗授权、进入执行模式并移入回收站；不会永久删除。',
    inputSchema: {
      type: 'object',
      properties: {
        paths: {
          type: 'array', items: { type: 'string' },
          description: '要移入回收站的容器内绝对路径列表，最多 60 项'
        },
        details: {
          type: 'array',
          description: '每个待删除文件的详情与作用说明',
          items: {
            type: 'object',
            properties: {
              path: { type: 'string', description: '与 paths 对应的路径' },
              purpose: { type: 'string', description: '该文件或目录的作用、内容与删除影响' }
            },
            required: ['path']
          }
        }
      },
      required: ['paths']
    }
  };

  function chatToolsForMode(mode) {
    return mode === 'execute' ? [...CHAT_TOOLS, ...CHAT_EXECUTE_TOOLS] : [...CHAT_TOOLS, CHAT_PROPOSE_DELETE_TOOL];
  }

  function compactPermissionOperation(operation) {
    let parsed;
    try {
      parsed = JSON.parse(JSON.stringify(operation || {}));
    } catch {
      parsed = {};
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) parsed = {};
    parsed.kind = String(parsed.kind || '容器文件操作').slice(0, 100);
    const serialized = () => {
      try { return JSON.stringify(parsed); } catch { return ''; }
    };
    if (Array.isArray(parsed.paths)) {
      while (serialized().length > 7500 && parsed.paths.length > 1) {
        parsed.paths = parsed.paths.slice(0, Math.max(1, Math.floor(parsed.paths.length / 2)));
        parsed.pathsTruncated = true;
      }
    }
    return serialized().length > 7500 ? { kind: parsed.kind, truncated: true } : parsed;
  }

  function permissionBulletList(paths, max = 8) {
    const list = (Array.isArray(paths) ? paths : []).filter(item => typeof item === 'string' && item);
    const shown = list.slice(0, max).map(item => `• ${item}`).join('\n');
    return list.length > max ? `${shown}\n• …另有 ${list.length - max} 项` : shown;
  }

  function settleChatPermission(decision) {
    const permission = state.chat.permission;
    if (!permission) return false;
    state.chat.permission = null;
    try { permission.resolve?.(decision); } catch { /* 页面重建后忽略 */ }
    return true;
  }

  function cancelChatPermission() {
    if (settleChatPermission('cancel')) render();
  }

  function settleChatDeleteConfirm(outcome) {
    const pending = state.chat.deleteConfirm;
    if (!pending) return false;
    state.chat.deleteConfirm = null;
    try { pending.resolve?.(outcome); } catch { /* 页面重建后忽略 */ }
    return true;
  }

  async function requestChatPermission(request) {
    const title = String(request?.title || '容器空间管理请求授权').trim().slice(0, 200) || '容器空间管理请求授权';
    const description = String(request?.description || '').trim().slice(0, 4000);
    const operation = compactPermissionOperation(request?.operation || {});
    const requestId = `csm-${Date.now()}-${++chatPermissionSeq}`;
    if (state.chat.stopRequested) return 'cancel';
    if (state.chat.permission) settleChatPermission('cancel');
    return await new Promise(resolve => {
      state.chat.permission = { requestId, title, description, operation, resolve };
      render();
    });
  }

  async function confirmChatDeleteRequest() {
    const pending = state.chat.deleteConfirm;
    if (!pending || pending.confirming) return;
    pending.confirming = true;
    render();
    const decision = await requestChatPermission({
      title: '进入执行模式并移入回收站授权',
      description: `用户已确认删除以下 ${pending.paths.length} 项。允许后将进入执行模式，并把这些项目移入各自目录旁的隐藏回收站（可恢复，不会永久删除）：\n${permissionBulletList(pending.paths)}`,
      operation: { kind: '进入执行模式并移入回收站', fromMode: 'readonly', toMode: 'execute', paths: pending.paths, recoverable: true }
    });
    if (state.chat.deleteConfirm !== pending) return;
    pending.confirming = false;
    if (decision === 'allow') {
      settleChatDeleteConfirm({ confirmed: true });
      return;
    }
    settleChatDeleteConfirm({
      confirmed: false,
      message: decision === 'deny' ? '用户已拒绝授权，未进入执行模式，未删除文件。' : '授权已取消或超时，未进入执行模式，未删除文件。'
    });
  }

  function chatPermissionHtml() {
    const permission = state.chat.permission;
    if (!permission) return '';
    let detail = '';
    try { detail = JSON.stringify(permission.operation || {}, null, 2); } catch { detail = String(permission.operation || ''); }
    return `<div class="chat-permission-mask" role="presentation">
      <section class="chat-permission-card" role="alertdialog" aria-modal="true" aria-labelledby="chat-permission-title">
        <div class="chat-permission-head"><span class="chat-permission-icon">${icon('lock')}</span><div><small>容器空间管理请求授权</small><h2 id="chat-permission-title">${esc(permission.title)}</h2></div></div>
        <p class="chat-permission-desc">${esc(permission.description)}</p>
        ${detail ? `<pre class="chat-permission-detail">${esc(detail)}</pre>` : ''}
        <div class="chat-permission-actions">
          <button class="btn btn-secondary" data-action="chat-permission-deny">拒绝</button>
          <button class="btn btn-primary" data-action="chat-permission-allow">${icon('check')}允许本次</button>
        </div>
        <p class="chat-hint">只授权本次操作，不会记住或改变宿主工具权限。</p>
      </section>
    </div>`;
  }

  function chatDeleteConfirmHtml() {
    const pending = state.chat.deleteConfirm;
    if (!pending) return '';
    const items = pending.items.map(item => `<li class="chat-delete-item">
        <div class="chat-delete-item-head"><strong>${esc(item.name)}</strong><span class="chat-delete-type">${esc(item.type || '')} · ${esc(formatBytes(item.size))}${item.modifiedAt ? ` · ${esc(formatDate(item.modifiedAt))}` : ''}</span></div>
        <code class="chat-delete-path">${esc(item.path)}</code>
        <p class="chat-delete-purpose">作用：${esc(item.purpose || '未提供用途说明')}</p>
      </li>`).join('');
    return `<section class="chat-delete-card" aria-label="删除确认">
      <div class="chat-delete-head"><span class="chat-delete-title">${icon('warning')}<strong>确认删除 ${pending.items.length} 项？</strong></span><small>当前为只读模式，确认后将弹窗授权并进入执行模式</small></div>
      <ul class="chat-delete-list">${items}</ul>
      <p class="chat-delete-hint">只会移入各自目录旁的隐藏回收站，可在回收站恢复，不会永久删除。</p>
      <div class="chat-delete-actions">
        <button type="button" class="btn btn-secondary" data-action="chat-delete-cancel" ${pending.confirming ? 'disabled' : ''}>取消</button>
        <button type="button" class="btn btn-danger" data-action="chat-delete-confirm" ${pending.confirming ? 'disabled' : ''}>${pending.confirming ? '等待授权…' : '确认删除'}</button>
      </div>
    </section>`;
  }

  async function executeChatTrashPaths(paths, checkpoint) {
    const done = [];
    const failures = [];
    for (const pathname of paths) {
      try {
        const moved = await invoke('ui.files.trash', { jobId: state.status.jobId, path: pathname });
        done.push(pathname);
        recordCheckpointOp(checkpoint, { kind: 'trash', path: pathname, trashId: moved?.id || '', name: moved?.name || '' });
      } catch (error) {
        failures.push({ path: pathname, message: error instanceof Error ? error.message : String(error) });
      }
    }
    if (done.length) {
      await refreshDirectoriesForPaths(state.status.jobId, done);
      persistChatState();
    }
    return { ok: failures.length === 0, done, failures, count: done.length };
  }

  function slimChatItem(item, includeParent = false) {
    const slim = {
      name: item.name, path: item.path, kind: item.kind, category: item.category,
      type: item.type || entryType(item), size: item.size,
      allocatedBytes: item.allocatedBytes, modifiedAt: formatDate(item.modifiedAt)
    };
    if (item.type === undefined) delete slim.type;
    if (item.category === undefined) delete slim.category;
    if (item.allocatedBytes === undefined) delete slim.allocatedBytes;
    if (item.folded) slim.folded = true;
    if (item.protected) slim.protected = true;
    if (includeParent && item.parentPath) slim.parentPath = item.parentPath;
    return slim;
  }

  async function runChatTool(name, args, onStatus, checkpoint) {
    const authorize = async (title, description, operation) => {
      if (typeof onStatus === 'function') onStatus('等待用户授权');
      const decision = await requestChatPermission({ title, description, operation });
      if (decision === 'allow') {
        if (typeof onStatus === 'function') onStatus(chatToolAction(name));
        return;
      }
      throw new Error(decision === 'deny' ? '用户已拒绝授权，未执行操作。' : '授权已取消或超时，未执行操作。');
    };
    if (name === 'space_storage_overview') {
      if (!state.status?.jobId) throw new Error('当前没有可用的扫描结果。');
      const directoryPath = typeof args?.directoryPath === 'string' && args.directoryPath.trim() ? args.directoryPath.trim() : '';
      if (directoryPath) {
        const limit = Math.min(40, Math.max(1, Math.round(Number(args?.limit) || 20)));
        const listing = await invoke('ui.scan.files', { jobId: state.status.jobId, mode: 'directory', directoryPath, sortBy: 'size', limit });
        return {
          scope: 'directory', directoryPath, total: listing.total || 0, offset: listing.offset || 0,
          limit: listing.limit || limit, nextOffset: listing.nextOffset ?? null, partial: Boolean(listing.partial),
          items: (listing.items || []).map(item => slimChatItem(item, true))
        };
      }
      const home = await invoke('ui.home', {});
      const status = home?.status || {};
      return {
        scope: 'root', loaded: Boolean(home?.loaded), rootPath: home?.rootPath || status.rootPath || '/',
        state: status.state || '', progress: status.progress || null, counts: home?.counts || null,
        categories: home?.categories || [], recent: (home?.recent || []).map(item => slimChatItem(item, true))
      };
    }
    if (!state.status?.jobId) throw new Error('当前没有可用的扫描结果。');
    if (name === 'space_browse_files') {
      const mode = typeof args?.mode === 'string' && CHAT_BROWSE_MODES.includes(args.mode) ? args.mode : '';
      if (!mode) throw new Error('不支持的浏览模式。');
      const params = { jobId: state.status.jobId, mode };
      if (mode === 'directory') {
        params.directoryPath = typeof args?.directoryPath === 'string' && args.directoryPath.trim()
          ? args.directoryPath.trim() : (state.status.rootPath || '/');
      } else if (mode === 'category') {
        if (!CHAT_CATEGORIES.includes(args?.category)) throw new Error('未知的文件分类。');
        params.category = args.category;
        if (typeof args?.extension === 'string' && args.extension.trim()) params.extension = args.extension.trim();
      } else if (mode === 'search') {
        const query = typeof args?.query === 'string' ? args.query.trim() : '';
        if (!query) throw new Error('搜索关键词不能为空。');
        params.query = query;
      }
      if (typeof args?.sortBy === 'string' && CHAT_SORT_FIELDS.includes(args.sortBy)) params.sortBy = args.sortBy;
      const offset = Math.max(0, Math.round(Number(args?.offset) || 0));
      const limit = Math.min(60, Math.max(1, Math.round(Number(args?.limit) || 30)));
      params.offset = offset;
      params.limit = limit;
      const listing = await invoke('ui.scan.files', params);
      return {
        mode, directoryPath: listing.directoryPath || null, listing: listing.listing || null,
        partial: Boolean(listing.partial), total: listing.total || 0, offset: listing.offset ?? offset,
        limit: listing.limit ?? limit, nextOffset: listing.nextOffset ?? null,
        ...(listing.types ? { types: listing.types } : {}),
        ...(listing.cleanup ? { cleanup: listing.cleanup } : {}),
        items: (listing.items || []).map(item => slimChatItem(item, mode !== 'directory'))
      };
    }
    if (name === 'space_list_directory') {
      const path = typeof args?.path === 'string' && args.path.trim() ? args.path.trim() : '/';
      const offset = Math.max(0, Math.round(Number(args?.offset) || 0));
      const limit = Math.min(80, Math.max(1, Math.round(Number(args?.limit) || 40)));
      const listing = await invoke('ui.scan.files', { jobId: state.status.jobId, mode: 'directory', directoryPath: path, sortBy: 'size', offset, limit });
      return {
        path, total: listing.total || 0, offset: listing.offset ?? offset, limit: listing.limit ?? limit,
        nextOffset: listing.nextOffset ?? null, partial: Boolean(listing.partial),
        items: (listing.items || []).map(item => slimChatItem(item))
      };
    }
    if (name === 'space_search_files') {
      const query = typeof args?.query === 'string' ? args.query.trim() : '';
      if (!query) throw new Error('搜索关键词不能为空。');
      const offset = Math.max(0, Math.round(Number(args?.offset) || 0));
      const limit = Math.min(60, Math.max(1, Math.round(Number(args?.limit) || 40)));
      const listing = await invoke('ui.scan.files', { jobId: state.status.jobId, mode: 'search', query, sortBy: 'size', offset, limit });
      return {
        query, total: listing.total || 0, offset: listing.offset ?? offset, limit: listing.limit ?? limit,
        nextOffset: listing.nextOffset ?? null, partial: Boolean(listing.partial),
        items: (listing.items || []).map(item => slimChatItem(item, true))
      };
    }
    if (name === 'space_read_text') {
      const path = typeof args?.path === 'string' ? args.path.trim() : '';
      if (!path) throw new Error('文件路径不能为空。');
      const entry = findEntry(path);
      if (entry && entry.kind === 'file' && entry.size > 64 * 1024) throw new Error('文件超过 64 KiB，仅支持小文本预览。');
      const preview = await invoke('ui.files.preview', { jobId: state.status.jobId, path });
      const text = String(preview.text || '').slice(0, 12000);
      return { path, text, truncated: Boolean(preview.truncated) || String(preview.text || '').length > 12000 };
    }
    if (name === 'space_scan_status') {
      const status = await invoke('ui.scan.current', {});
      if (!status) return { loaded: false };
      return {
        loaded: true, jobId: status.jobId, rootPath: status.rootPath, state: status.state,
        progress: status.progress || null, incomplete: Boolean(status.incomplete),
        cancelRequested: Boolean(status.cancelRequested), error: status.error || ''
      };
    }
    if (name === 'space_trash_list') {
      const data = await invoke('ui.trash.list', {});
      const limit = Math.min(100, Math.max(1, Math.round(Number(args?.limit) || 50)));
      const all = Array.isArray(data?.items) ? data.items : [];
      return {
        total: Number(data?.total) || all.length, limit,
        items: all.slice(0, limit).map(item => ({
          id: item.id, name: item.name, kind: item.kind, size: item.size,
          originalPath: item.originalPath, deletedAt: item.deletedAt
        }))
      };
    }
    if (name === 'space_propose_delete') {
      const paths = Array.isArray(args?.paths)
        ? [...new Set(args.paths.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim()))].slice(0, 60)
        : [];
      if (!paths.length) throw new Error('需要提供至少一个要移入回收站的路径。');
      const details = new Map();
      for (const detail of Array.isArray(args?.details) ? args.details : []) {
        if (detail && typeof detail.path === 'string' && typeof detail.purpose === 'string' && detail.purpose.trim()) {
          details.set(detail.path.trim(), detail.purpose.trim().slice(0, 300));
        }
      }
      const root = state.status.rootPath || '/';
      const items = [];
      for (const pathname of paths) {
        if (!pathname.startsWith('/') || pathname === '/' || pathname === root || pathname.endsWith('/.container-space-trash') || pathname.includes('/.container-space-trash/')) {
          throw new Error(`路径不能移入回收站：${pathname}。`);
        }
        if (typeof onStatus === 'function') onStatus('正在核对删除目标');
        const slash = pathname.lastIndexOf('/');
        const parent = slash <= 0 ? '/' : pathname.slice(0, slash);
        let found = null;
        try {
          const view = await invoke('ui.scan.view', { jobId: state.status.jobId, directoryPath: parent, selectedPath: pathname });
          found = view?.selected || null;
        } catch { found = null; }
        if (!found || found.path !== pathname) throw new Error(`路径不在当前扫描索引中：${pathname}，请先检索确认。`);
        if (found.protected) throw new Error(`受保护路径不能移入回收站：${pathname}。`);
        const purpose = details.get(pathname) || state.notes.entries?.[pathname]?.text || found.purpose || '';
        items.push({
          path: pathname, name: found.name || pathname.slice(slash + 1), kind: found.kind,
          type: entryType(found), size: Number(found.size) || 0, modifiedAt: Number(found.modifiedAt) || 0,
          purpose: String(purpose || '').slice(0, 300)
        });
      }
      const outcome = await new Promise(resolve => {
        state.chat.deleteConfirm = { paths, items, resolve, confirming: false };
        render();
      });
      if (!outcome?.confirmed) {
        return { confirmed: false, executed: false, mode: state.chat.mode, message: outcome?.message || '用户未确认删除，未修改任何文件。' };
      }
      state.chat.mode = 'execute';
      persistChatState();
      render();
      if (typeof onStatus === 'function') onStatus('正在移入回收站');
      const result = await executeChatTrashPaths(paths, checkpoint);
      return { confirmed: true, enteredExecuteMode: true, mode: 'execute', recoverable: true, ...result };
    }
    const requireExecute = () => {
      if (state.chat.mode !== 'execute') throw new Error('只读模式已拒绝：当前只能读取和分析，不能移入回收站或修改文件。');
      if (!state.status?.jobId) throw new Error('当前没有可用的扫描结果。');
    };
    if (name === 'space_trash_paths') {
      requireExecute();
      const paths = Array.isArray(args?.paths)
        ? [...new Set(args.paths.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim()))].slice(0, 60)
        : [];
      if (!paths.length) throw new Error('需要提供至少一个要移入回收站的路径。');
      await authorize('移入回收站授权',
        `AI 请求将以下 ${paths.length} 项移入各自目录旁的隐藏回收站（可恢复，不会永久删除）：\n${permissionBulletList(paths)}`,
        { kind: '移入回收站', paths, recoverable: true });
      return await executeChatTrashPaths(paths, checkpoint);
    }
    if (name === 'space_create_entry') {
      requireExecute();
      const parentPath = typeof args?.parentPath === 'string' ? args.parentPath.trim() : '';
      const entryName = typeof args?.name === 'string' ? args.name.trim() : '';
      if (!parentPath || !entryName) throw new Error('需要提供父目录和名称。');
      const kind = args?.kind === 'file' ? 'file' : 'folder';
      await authorize(kind === 'file' ? '新建文本文件授权' : '新建文件夹授权',
        `AI 请求在 ${parentPath} 新建${kind === 'file' ? '文本文件' : '文件夹'}“${entryName}”。`,
        { kind: kind === 'file' ? '新建文本文件' : '新建文件夹', parentPath, name: entryName });
      const result = await invoke('ui.files.create', { jobId: state.status.jobId, parentPath, name: entryName, kind });
      const createdPath = result?.path || `${parentPath}/${entryName}`;
      if (result?.path) await refreshDirectoriesForPaths(state.status.jobId, [result.path]);
      recordCheckpointOp(checkpoint, { kind: 'create', path: createdPath });
      return { ok: true, path: createdPath, kind: result?.kind || kind };
    }
    if (name === 'space_rename_entry') {
      requireExecute();
      const pathname = typeof args?.path === 'string' ? args.path.trim() : '';
      const newName = typeof args?.name === 'string' ? args.name.trim() : '';
      if (!pathname || !newName) throw new Error('需要提供原路径和新名称。');
      await authorize('重命名授权', `AI 请求将 ${pathname} 重命名为“${newName}”。`,
        { kind: '重命名', path: pathname, newName });
      const result = await invoke('ui.files.rename', { jobId: state.status.jobId, path: pathname, name: newName });
      if (result?.from && result?.to) await refreshDirectoriesForPaths(state.status.jobId, [result.from, result.to]);
      if (result?.to) recordCheckpointOp(checkpoint, { kind: 'rename', from: result.from || pathname, to: result.to });
      return { ok: true, from: result?.from || pathname, to: result?.to || '' };
    }
    if (name === 'space_move_entry') {
      requireExecute();
      const pathname = typeof args?.path === 'string' ? args.path.trim() : '';
      const destinationPath = typeof args?.destinationPath === 'string' ? args.destinationPath.trim() : '';
      if (!pathname || !destinationPath) throw new Error('需要提供源路径和目标完整路径。');
      await authorize('移动授权', `AI 请求将 ${pathname} 移动到 ${destinationPath}。`,
        { kind: '移动', path: pathname, destinationPath });
      const result = await invoke('ui.files.move', { jobId: state.status.jobId, path: pathname, destinationPath });
      if (result?.from && result?.to) await refreshDirectoriesForPaths(state.status.jobId, [result.from, result.to]);
      recordCheckpointOp(checkpoint, { kind: 'move', from: result?.from || pathname, to: result?.to || destinationPath });
      return { ok: true, from: result?.from || pathname, to: result?.to || destinationPath };
    }
    if (name === 'space_restore_trash') {
      requireExecute();
      const id = typeof args?.id === 'string' ? args.id.trim() : '';
      if (!id) throw new Error('需要提供回收站项目 ID。');
      await authorize('恢复回收站项目授权', `AI 请求将回收站项目 ${id} 恢复到原位置。`,
        { kind: '恢复回收站项目', id });
      const result = await invoke('ui.trash.restore', { jobId: state.status.jobId, id });
      if (result?.originalPath) await refreshDirectoriesForPaths(state.status.jobId, [result.originalPath]);
      if (result?.originalPath) recordCheckpointOp(checkpoint, { kind: 'restore', id: result.id || id, originalPath: result.originalPath });
      return { ok: true, id: result?.id || id, originalPath: result?.originalPath || '' };
    }
    if (name === 'space_clean_cleanup') {
      requireExecute();
      const mode = args?.mode === 'cache' ? 'cache' : args?.mode === 'empty' ? 'empty' : '';
      if (!mode) throw new Error('清理模式必须是 empty 或 cache。');
      let preview = null;
      try { preview = await invoke('ui.scan.cleanup', { jobId: state.status.jobId, mode }); } catch { /* 执行时仍会重新校验 */ }
      const previewItems = Array.isArray(preview?.items) ? preview.items.map(item => item?.path).filter(Boolean) : [];
      const previewCount = Number.isFinite(Number(preview?.count)) ? Number(preview.count) : previewItems.length;
      const label = mode === 'cache' ? '缓存目录' : '空目录';
      const description = previewCount > 0
        ? `AI 请求将当前扫描中可清理的 ${formatCount(previewCount)} 个${label}移入回收站（可恢复，不会永久删除）：\n${permissionBulletList(previewItems)}`
        : `AI 请求将当前扫描中全部可清理的${label}移入回收站（可恢复，不会永久删除）。`;
      await authorize('批量清理授权', description,
        { kind: '批量移入回收站', mode, count: previewCount, paths: previewItems.slice(0, 60), recoverable: true });
      const result = await invoke(mode === 'cache' ? 'ui.files.cleanCache' : 'ui.files.cleanEmpty', { jobId: state.status.jobId });
      const done = Array.isArray(result?.done) ? result.done : [];
      const failures = Array.isArray(result?.failures) ? result.failures : [];
      if (done.length) await refreshDirectoriesForPaths(state.status.jobId, done);
      const doneItems = new Map((Array.isArray(result?.doneItems) ? result.doneItems : []).map(item => [item.path, item]));
      for (const pathname of done) {
        const item = doneItems.get(pathname);
        recordCheckpointOp(checkpoint, { kind: 'trash', path: pathname, trashId: item?.id || '', name: item?.name || '' });
      }
      if (done.length) persistChatState();
      return {
        ok: failures.length === 0, mode, done, failures,
        movedBytes: mode === 'cache' ? Number(result?.movedBytes) || 0 : 0,
        unknown: mode === 'cache' ? Number(result?.unknown) || 0 : 0
      };
    }
    throw new Error(state.chat.mode === 'execute' ? `不支持的执行工具：${name}` : `只允许只读工具，已拒绝：${name}`);
  }

  function chatPageHtml() {
    const c = state.chat;
    if (!Array.isArray(c.sessions) || !c.sessions.length) ensureChatSession();
    const activeSession = c.sessions.find(session => session.id === c.currentId);
    const chatTitle = activeSession?.title || 'AI 对话';
    const sessionList = [...c.sessions].sort((a, b) => b.updatedAt - a.updatedAt);
    const historyPanel = c.historyOpen
      ? `<section class="chat-sessions" aria-label="历史会话"><div class="chat-sessions-head"><strong>历史会话（${c.sessions.length}）</strong><button class="mini-btn" data-action="chat-history-toggle">收起</button></div>${sessionList.map(session => {
          const count = (session.messages || []).filter(item => item.role === 'user' || item.role === 'assistant').length;
          return `<div class="chat-session-item ${session.id === c.currentId ? 'active' : ''}"><button class="chat-session-open" data-action="chat-session" data-session-id="${esc(session.id)}"><strong>${esc(session.title || 'AI 对话')}</strong><small>${esc(formatRecentTime(session.updatedAt))} · ${count} 条消息</small></button><button class="chat-session-delete" data-action="chat-session-delete" data-session-id="${esc(session.id)}" aria-label="删除会话">${icon('trash')}</button></div>`;
        }).join('')}</section>`
      : '';
    const provider = state.ai.providers.find(item => item.id === state.ai.providerId);
    const model = state.ai.models.find(item => (item.id || item.name) === state.ai.model);
    const providerLabel = provider?.name || provider?.id || '未选择供应商';
    const modelLabel = model?.name || model?.id || state.ai.model || '未选择模型';
    const config = state.ai.ready ? ''
      : `<div class="chat-config"><p class="chat-hint">${state.ai.error ? esc(state.ai.error) : '读取 AiCode 已配置的 AI 供应商后即可开始对话。'}</p><div class="chat-toolbar"><button class="mini-btn" data-action="load-ai-settings" ${state.ai.loading ? 'disabled' : ''}>${state.ai.loading ? '读取中…' : '读取供应商'}</button></div></div>`;
    const visibleMessages = c.messages.map((item, index) => ({ item, index })).filter(({ item }) => item.role === 'user' || item.content || item.reasoning || item.tools?.length || item.status || item.live || item.task);
    const bubbles = visibleMessages.length
      ? visibleMessages.map(({ item, index }) => chatMessageHtml(item, index)).join('')
      : `<div class="chat-empty"><strong>有什么可以帮你？</strong><p>输入消息，与 AI 对话。可以问我“哪些目录占用最大”“这个目录里的文件有什么用途”。左下角可切换只读或执行模式：只读只分析和给出建议，让 AI 删除文件时会先检索并列出文件详情与作用，再由你确认；执行模式每次修改前都会弹窗请你授权。每条你发的消息都带检查点，可随时撤销文件改动或对话。</p></div>`;
    const selects = state.ai.ready
      ? `<select id="ai-provider" class="chat-provider-select" aria-label="AI 供应商" ${c.busy ? 'disabled' : ''}>${state.ai.providers.map(item => `<option value="${esc(item.id)}" ${item.id === state.ai.providerId ? 'selected' : ''}>${esc(item.name || item.id)}</option>`).join('')}</select><select id="ai-model" class="chat-model-select" aria-label="AI 模型" ${c.busy ? 'disabled' : ''}>${state.ai.models.map(item => `<option value="${esc(item.id || item.name)}" ${(item.id || item.name) === state.ai.model ? 'selected' : ''}>${esc(item.name || item.id)}</option>`).join('')}</select>`
      : '';
    const userMarkers = chatUserMarkersHtml();
    const chatMode = c.mode === 'execute' ? 'execute' : 'readonly';
    const chatModeLabel = chatMode === 'execute' ? '执行' : '只读';
    const chatModeTitle = chatMode === 'execute'
      ? '执行模式：AI 请求修改时会弹窗请你授权，只把项目移入回收站（不会永久删除），点击切换为只读'
      : '只读模式：AI 只能查看和分析，让 AI 删除时会先确认并弹窗进入执行模式；点击切换为执行';
    return `<section class="page chat-page" aria-label="AI 对话">
      <header class="chat-head">
        <button class="icon-btn" data-action="open-drawer" aria-label="打开设置">${icon('settings')}</button>
        <div class="chat-head-main"><h1 class="chat-head-title" title="${esc(chatTitle)}">${esc(chatTitle)}</h1><div class="chat-head-model"><span class="chat-model-dot"></span>${esc(providerLabel)}${state.ai.ready ? ` · ${esc(modelLabel)}` : ''}</div></div>
        <div class="chat-head-actions"><button class="icon-btn ${c.historyOpen ? 'active' : ''}" data-action="chat-history-toggle" aria-label="历史会话">${icon('clock')}</button><button class="icon-btn" data-action="chat-clear" aria-label="新建对话">${icon('plus')}</button><button class="icon-btn" data-action="open-sheet" data-sheet="settings" aria-label="设置">${icon('more')}</button></div>
      </header>
      ${historyPanel}
      <div class="chat-stage${userMarkers ? ' has-markers' : ''}">
        <div class="chat-body">
          ${config}
          <div class="chat-messages">${bubbles}</div>
          ${c.error ? `<p class="chat-error">${esc(c.error)}</p>` : ''}
        </div>
        ${userMarkers}
        <button type="button" class="chat-jump-bottom${c.showJumpBottom ? ' visible' : ''}" data-action="chat-jump-bottom" aria-label="回到最新消息" title="回到最新消息" aria-hidden="${c.showJumpBottom ? 'false' : 'true'}" tabindex="${c.showJumpBottom ? '0' : '-1'}">${icon('arrowDown')}<span>回到底部</span></button>
      </div>
      <div class="chat-bottom">
        ${chatDeleteConfirmHtml()}
        <div class="chat-status-bar"><span class="chat-status-name">${esc(providerLabel)}${state.ai.ready ? ` · ${esc(modelLabel)}` : ''}</span><span class="chat-status-dot"></span><span>↑${esc(formatCount(c.usage?.input || 0))}</span><span>↓${esc(formatCount(c.usage?.output || 0))}</span><span class="chat-status-state">${c.busy ? (c.stopRequested ? '正在停止' : '生成中') : (state.ai.ready ? '就绪' : '未配置')}</span></div>
        <div class="chat-composer">
          <textarea id="chat-input" placeholder="输入消息，与 AI 对话..." ${c.busy ? 'disabled' : ''}>${esc(c.draft)}</textarea>
          <div class="chat-composer-row">
            <button type="button" class="chat-mode-pill ${chatMode}" data-action="chat-mode-toggle" aria-label="AI 模式：${chatModeLabel}，点击切换" aria-pressed="${chatMode === 'execute'}" title="${chatModeTitle}" ${c.busy ? 'disabled' : ''}>${icon(chatMode === 'execute' ? 'play' : 'lock')}<span>${chatModeLabel}</span></button>
            ${selects}
            <button class="chat-icon-btn" data-action="nav-browse" aria-label="浏览文件">${icon('folder')}</button>
            ${c.busy ? `<button class="chat-stop-btn" data-action="chat-stop" ${c.stopRequested ? 'disabled' : ''}>${c.stopRequested ? '停止中' : '停止'}</button>` : ''}
            <button class="chat-send-btn" data-action="chat-send" aria-label="发送" ${c.busy ? 'disabled' : ''}>${icon('arrowUp')}</button>
          </div>
        </div>
      </div>
    </section>`;
  }

  async function stopChatGeneration() {
    const c = state.chat;
    if (!c.busy) return;
    c.stopRequested = true;
    settleChatDeleteConfirm({ confirmed: false, message: '用户已停止，未执行删除。' });
    cancelChatPermission();
    const liveMessage = [...c.messages].reverse().find(item => item.live);
    if (liveMessage) {
      liveMessage.status = '正在停止…';
      if (liveMessage.task) { liveMessage.phase = 'waiting'; liveMessage.waitText = '正在停止…'; }
    }
    render();
    if (c.activeHandleId) {
      try { await window.aicode.model.close?.({ handleId: c.activeHandleId }); } catch { /* 流可能已结束 */ }
    }
  }

  async function sendChatMessage() {
    if (state.chat.busy) return;
    const text = state.chat.draft.trim();
    if (!text) { notify('请输入想询问的内容'); return; }
    if (!state.ai.ready) await loadAiSettings();
    if (!state.ai.ready) { state.chat.error = state.ai.error || '请先选择可用的 AI 供应商和模型。'; render(); return; }
    const c = state.chat;
    const chatMode = c.mode === 'execute' ? 'execute' : 'readonly';
    const chatTools = chatToolsForMode(chatMode);
    c.busy = true;
    c.stopRequested = false;
    c.activeHandleId = '';
    c.error = '';
    c.checkpointMenu = null;
    const checkpoint = { id: `cp-${Date.now()}-${++checkpointSeq}`, ops: [] };
    c.messages.push({ role: 'user', content: text, createdAt: Date.now(), checkpoint });
    c.history.push({ role: 'user', content: text });
    c.draft = '';
    c.scrollToEnd = true;
    c.atBottom = true;
    c.showJumpBottom = false;
    state.pendingFocus = 'chat-input';
    persistChatState();
    render();
    let handleId = '';
    let task = null;
    let stopped = false;
    try {
      const root = state.status?.rootPath || '/';
      const scanned = state.status?.progress ? `当前扫描根目录 ${root}，已扫描 ${formatCount(state.status.progress.scannedEntries || 0)} 项。` : `当前根目录 ${root}。`;
      const systemPrompt = chatMode === 'execute'
        ? `你是容器空间管理插件里的 AI 对话助手，当前为执行模式。${scanned}你可以按需调用插件工具：space_storage_overview、space_browse_files（支持 directory/category/recent/large/hidden/empty/cache/search 模式及 offset/limit 分页）、space_list_directory、space_search_files、space_read_text、space_scan_status、space_trash_list；也可以调用执行工具 space_create_entry、space_rename_entry、space_move_entry、space_trash_paths、space_restore_trash、space_clean_cleanup。需要文件清单或可清理目录时必须调用工具分页获取，不要把完整目录树或全部文件内容一次性塞进对话，也不要编造工具未返回的路径。每次执行工具前界面都会弹窗请用户授权；用户拒绝或取消时不要重复请求同一操作，如实说明未执行。删除和清理一律移入隐藏回收站（可恢复），不要把移入回收站说成永久删除，也不要绕过回收站；永久删除仍由用户在回收站确认。修改前先用查询工具确认目标和影响，只有用户明确要求时才调用执行工具；不需要生成供转发的清理候选清单，直接按需调用工具并在界面请求授权即可。执行后如实汇报成功、失败与数量。普通回复列出多个条目或步骤时必须使用分行项目列表，便于阅读。请使用中文回答，不确定时明确说明。`
        : `你是容器空间管理插件里的 AI 对话助手，当前为只读模式。${scanned}你可以按需调用只读工具：space_storage_overview、space_browse_files（支持 directory/category/recent/large/hidden/empty/cache/search 模式及 offset/limit 分页）、space_list_directory、space_search_files、space_read_text、space_scan_status、space_trash_list。需要文件清单或可清理目录时必须调用工具分页获取，不要把完整目录树或全部文件内容一次性塞进对话，也不要编造工具未返回的路径。当用户明确要求删除、移入回收站或清理某个文件/目录时，不要直接拒绝：先用只读工具完成检索（browse/list/search/read_text 等），确认路径、类型、大小、修改时间与作用（可读取文本或参考已有 AI 说明），在回复中逐项给出文件详情及作用，说明将移入回收站（可恢复，不永久删除）；随后调用 space_propose_delete 提交删除确认，paths 填待删除路径，details 为每个路径填写 purpose（作用与删除影响）。页面会展示确认卡片；用户确认后会弹窗授权并自动进入执行模式、由工具移入回收站。用户取消或拒绝授权时如实说明未删除、不要重复提交同一操作。绝对禁止直接调用或声称调用执行类工具（space_trash_paths、space_create_entry、space_rename_entry、space_move_entry、space_restore_trash、space_clean_cleanup），也不能宣称已经删除、移动、重命名或创建文件，不要请求这些工具；绝对禁止删除、移动、重命名、写入、创建、清理、执行命令或修改权限（space_propose_delete 只是只读模式下的删除确认提交，不会自行修改文件）。只读模式本身不能改动文件，也不要生成供转发主会话的清理候选清单。普通回复列出多个条目或步骤时必须使用分行项目列表，便于阅读。请使用中文回答，不确定时明确说明。`;
      const created = await window.aicode.model.create({ providerId: state.ai.providerId, model: state.ai.model, systemPrompt, params: { maxOutputTokens: 1800 } });
      handleId = typeof created.handle === 'string' ? created.handle : created.handle?.id;
      if (!handleId) throw new Error('模型句柄创建失败。');
      c.activeHandleId = handleId;
      task = {
        role: 'assistant', task: true, steps: [], finalContent: '', content: '',
        live: true, taskState: 'running', startedAt: Date.now(), durationMs: 0,
        usage: { input: 0, output: 0 }, expanded: null, phase: 'waiting', waitText: '正在等待模型响应'
      };
      c.messages.push(task);
      c.scrollToEnd = true;
      render();
      for (let round = 0; round < 6; round += 1) {
        if (c.stopRequested) { stopped = true; break; }
        task.phase = 'waiting';
        task.waitText = round === 0 ? '正在等待模型响应' : '正在整理工具结果';
        scheduleChatRender();
        const roundStartIndex = task.steps.length;
        const roundReasoningSteps = [];
        const roundTextSteps = [];
        const result = await window.aicode.model.stream({ handleId, messages: c.history, tools: chatTools }, event => {
          if (event.type === 'text') {
            closeChatReasoning(task);
            let step = roundTextSteps[roundTextSteps.length - 1];
            if (!step || task.steps[task.steps.length - 1] !== step) {
              step = { kind: 'text', text: '' };
              task.steps.push(step);
              roundTextSteps.push(step);
            }
            step.text += event.text || '';
            task.phase = 'text';
            task.waitText = '';
            scheduleChatRender();
          } else if (event.type === 'reasoning') {
            let step = roundReasoningSteps[roundReasoningSteps.length - 1];
            if (!step || step.endedAt || task.steps[task.steps.length - 1] !== step) {
              step = { kind: 'reasoning', text: '', startedAt: Date.now(), endedAt: 0, durationMs: 0, open: null };
              task.steps.push(step);
              roundReasoningSteps.push(step);
            }
            step.text += event.text || '';
            task.phase = 'reasoning';
            task.waitText = '正在思考';
            scheduleChatRender();
          } else if (event.type === 'toolCall') {
            closeChatReasoning(task);
            task.phase = 'preparing';
            task.waitText = chatToolAction(event.name);
            scheduleChatRender();
          } else if (event.type === 'retry') {
            task.phase = 'retry';
            task.waitText = `模型重试中（${event.attempt || '?'}/${event.maxRetries || '?'}）`;
            scheduleChatRender();
          } else if (event.type === 'keySwitch') {
            task.phase = 'keySwitch';
            task.waitText = `切换密钥（${event.index || '?'}/${event.total || '?'}）`;
            scheduleChatRender();
          }
        });
        const final = result?.final || {};
        closeChatReasoning(task);
        if (typeof final.reasoning === 'string' && final.reasoning) {
          let target = roundReasoningSteps[roundReasoningSteps.length - 1];
          if (!target) {
            target = { kind: 'reasoning', text: '', startedAt: Date.now(), endedAt: 0, durationMs: 0, open: null };
            task.steps.splice(roundStartIndex, 0, target);
            roundReasoningSteps.push(target);
          }
          target.text = final.reasoning;
          if (!target.endedAt) {
            target.endedAt = Date.now();
            target.durationMs = Math.max(0, target.endedAt - (target.startedAt || target.endedAt));
          }
        }
        const roundText = roundTextSteps.map(step => step.text).join('');
        const completeText = typeof final.content === 'string' && final.content ? final.content : roundText;
        if (completeText) {
          if (roundTextSteps.length) {
            roundTextSteps[0].text = completeText;
            for (let i = 1; i < roundTextSteps.length; i += 1) {
              const index = task.steps.indexOf(roundTextSteps[i]);
              if (index >= 0) task.steps.splice(index, 1);
            }
          } else {
            const step = { kind: 'text', text: completeText };
            task.steps.push(step);
            roundTextSteps.push(step);
          }
        }
        const usage = final.usage || {};
        const inputTokens = Number(usage.input) || 0;
        const outputTokens = Number(usage.output) || 0;
        task.usage.input = (task.usage.input || 0) + inputTokens;
        task.usage.output = (task.usage.output || 0) + outputTokens;
        c.usage.input = (c.usage.input || 0) + inputTokens;
        c.usage.output = (c.usage.output || 0) + outputTokens;
        const cancelled = c.stopRequested || result?.status === 'cancelled';
        if (cancelled) {
          settleChatTaskText(task, roundTextSteps, completeText);
          finishChatTask(task, 'stopped');
          c.history.push({ role: 'assistant', content: completeText || '', reasoning: final.reasoning || undefined, providerState: final.providerState });
          stopped = true;
          render();
          break;
        }
        if (result?.status && result.status !== 'success') throw new Error(result.error?.message || result.error?.code || '模型请求失败。');
        const calls = final.toolCalls || [];
        c.history.push({ role: 'assistant', content: final.content || '', reasoning: final.reasoning, providerState: final.providerState, ...(calls.length ? { toolCalls: calls } : {}) });
        if (!calls.length) {
          settleChatTaskText(task, roundTextSteps, completeText);
          finishChatTask(task, 'done');
          render();
          break;
        }
        task.phase = 'tool';
        task.waitText = '';
        const toolsStep = {
          kind: 'tools',
          open: null,
          items: calls.map(call => ({
            id: call.id, name: call.name, label: chatToolLabel(call.name), arg: chatToolArg(call),
            argsDetail: formatChatToolDetail(call.arguments), status: 'running',
            statusText: chatToolAction(call.name), result: '', resultDetail: '', open: null
          }))
        };
        task.steps.push(toolsStep);
        render();
        let executed = 0;
        for (let index = 0; index < calls.length; index += 1) {
          if (c.stopRequested) break;
          const call = calls[index];
          const toolItem = toolsStep.items[index];
          toolItem.status = 'running';
          toolItem.statusText = chatToolAction(call.name);
          render();
          let output;
          try {
            output = await runChatTool(call.name, call.arguments || {}, status => {
              toolItem.statusText = status;
              render();
            }, checkpoint);
          } catch (error) { output = { error: error instanceof Error ? error.message : String(error) }; }
          toolItem.status = output?.error ? 'error' : 'done';
          toolItem.result = chatToolResult(call.name, output);
          toolItem.resultDetail = formatChatToolDetail(output);
          toolItem.statusText = '';
          c.history.push({ role: 'tool', toolCallId: call.id, name: call.name, content: typeof output === 'string' ? output : JSON.stringify(output) });
          executed = index + 1;
          render();
        }
        if (c.stopRequested) {
          for (let index = executed; index < calls.length; index += 1) {
            const call = calls[index];
            const toolItem = toolsStep.items[index];
            toolItem.status = 'stopped';
            toolItem.statusText = '已停止';
            toolItem.result = '已停止';
            c.history.push({ role: 'tool', toolCallId: call.id, name: call.name, content: JSON.stringify({ error: '用户已停止，未执行。' }) });
          }
          stopped = true;
          finishChatTask(task, 'stopped');
          render();
          break;
        }
      }
      if (task.live) {
        finishChatTask(task, stopped ? 'stopped' : 'done');
        render();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (task?.live) finishChatTask(task, 'error');
      else if (!task) c.messages.push({ role: 'assistant', content: `请求失败：${message}`, isError: true });
      c.error = `AI 对话失败：${message}`;
    } finally {
      settleChatDeleteConfirm({ confirmed: false, message: '对话已停止，未执行删除。' });
      if (c.permission) settleChatPermission('cancel');
      if (chatStreamTimer) { window.clearTimeout?.(chatStreamTimer); chatStreamTimer = null; }
      if (handleId) await window.aicode.model.close?.({ handleId }).catch(() => undefined);
      c.activeHandleId = '';
      c.busy = false;
      c.stopRequested = false;
      if (c.atBottom) {
        c.scrollToEnd = true;
        c.showJumpBottom = false;
      }
      persistChatState();
      render();
    }
  }

  async function analyzeCleanupWithAI(scope) {
    if (!state.status?.jobId) { notify('当前没有可用的扫描结果'); return; }
    if (state.chat.busy) { notify('AI 正在回复，请先停止或等待完成'); return; }
    const mode = scope === 'cache' ? 'cache' : 'empty';
    let summary;
    try {
      summary = await invoke('ui.scan.files', { jobId: state.status.jobId, mode, limit: 1, offset: 0 });
    } catch (error) {
      showError(error);
      return;
    }
    const count = Number(summary?.cleanup?.count ?? summary?.total) || 0;
    if (!count) { notify(mode === 'cache' ? '当前没有可交给 AI 分析的缓存目录' : '当前没有可交给 AI 分析的空目录'); return; }
    const isCache = mode === 'cache';
    const bytes = isCache ? Number(summary?.cleanup?.bytes) || 0 : 0;
    const unknown = isCache ? Number(summary?.cleanup?.unknown) || 0 : 0;
    const sizeInfo = isCache && (bytes || unknown)
      ? `（${unknown ? '已统计约 ' : '约 '}${formatBytes(bytes)}${unknown ? `，${formatCount(unknown)} 项快扫未展开` : ''}）`
      : '';
    const toolHint = `space_browse_files（mode:"${mode}"）`;
    const text = isCache
      ? `【缓存清理 AI 分析】当前扫描共检索到 ${formatCount(count)} 个缓存目录${sizeInfo}。请只做分析，不要移入回收站、清理或删除任何文件。请调用 ${toolHint} 工具按 offset/limit 分页获取可清理目录（可按需继续翻页），只根据工具返回的目录分析是否适合清理、可能影响哪些项目或工具、哪些需要保留或谨慎处理，并给出建议；不要臆造未获取的路径，也不要把全部条目逐条复述。`
      : `【空目录清理 AI 分析】当前扫描共检索到 ${formatCount(count)} 个空目录。请只做分析，不要移入回收站、清理或删除任何文件。请调用 ${toolHint} 工具按 offset/limit 分页获取可清理目录，只根据工具返回的目录判断是否适合清理、是否可能是项目或应用需要的占位目录、哪些需要谨慎处理，并给出建议；不要臆造未获取的路径，也不要把全部条目逐条复述。`;
    persistChatState();
    const c = state.chat;
    const session = emptyChatSession();
    session.title = isCache ? '缓存清理分析' : '空目录清理分析';
    session.mode = 'readonly';
    c.sessions.unshift(session);
    c.sessions = c.sessions.slice(0, 20);
    applyChatSession(session);
    await switchView('chat');
    c.draft = text;
    c.scrollToEnd = true;
    c.atBottom = true;
    c.showJumpBottom = false;
    render();
    await sendChatMessage();
  }

  const NOTE_TOOL = {
    type: 'custom', name: 'write_entry_notes',
    description: '提交为文件或文件夹生成的中文说明列表，只记录说明，不执行任何文件操作。',
    inputSchema: {
      type: 'object',
      properties: {
        notes: {
          type: 'array',
          items: {
            type: 'object',
            properties: { path: { type: 'string' }, text: { type: 'string' } },
            required: ['path', 'text']
          }
        }
      },
      required: ['notes']
    }
  };

  function notesFromArray(list) {
    const notes = {};
    for (const entry of Array.isArray(list) ? list : []) {
      const path = typeof entry?.path === 'string' ? entry.path : '';
      const text = entry?.text ?? entry?.description ?? entry?.note;
      if (path && typeof text === 'string' && text.trim()) notes[path] = text.trim().slice(0, 200);
    }
    return notes;
  }

  function parseNotesMap(text) {
    const raw = String(text || '').trim();
    const sources = [raw];
    for (const match of raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) sources.unshift(match[1]);
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) sources.push(raw.slice(start, end + 1));
    const arrayStart = raw.indexOf('[');
    const arrayEnd = raw.lastIndexOf(']');
    if (arrayStart >= 0 && arrayEnd > arrayStart) sources.push(raw.slice(arrayStart, arrayEnd + 1));
    for (const source of sources) {
      try {
        const parsed = JSON.parse(source.trim());
        if (Array.isArray(parsed)) {
          const notes = notesFromArray(parsed);
          if (Object.keys(notes).length) return notes;
          continue;
        }
        if (!parsed || typeof parsed !== 'object') continue;
        if (Array.isArray(parsed.notes)) {
          const notes = notesFromArray(parsed.notes);
          if (Object.keys(notes).length) return notes;
        }
        if (Array.isArray(parsed.items)) {
          const notes = notesFromArray(parsed.items);
          if (Object.keys(notes).length) return notes;
        }
        const map = parsed.notes && typeof parsed.notes === 'object' && !Array.isArray(parsed.notes) ? parsed.notes : parsed;
        const notes = {};
        for (const [key, value] of Object.entries(map)) {
          const text = typeof value === 'string' ? value : value?.text ?? value?.description ?? value?.note;
          if (typeof text === 'string' && text.trim()) notes[key] = text.trim().slice(0, 200);
        }
        if (Object.keys(notes).length) return notes;
      } catch { /* 不是 JSON，继续尝试 */ }
    }
    return {};
  }

  function extractNotesFromText(text, candidates) {
    const notes = {};
    const lines = String(text || '').split(/\r?\n/);
    for (const item of candidates) {
      const index = lines.findIndex(line => line.includes(item.path));
      if (index < 0) continue;
      const line = lines[index];
      let after = line.slice(line.indexOf(item.path) + item.path.length)
        .replace(/^[\s"'`：:，,\-—–>\]】)]+/, '').trim();
      if (!after) {
        after = (lines[index + 1] || '').trim().replace(/^[-*•\d.、)\s]+/, '').trim();
        if (after.includes('/')) after = '';
      }
      if (after) notes[item.path] = after.slice(0, 200);
    }
    return notes;
  }

  function notesFromToolCalls(calls) {
    const notes = {};
    for (const call of Array.isArray(calls) ? calls : []) {
      if (call?.name !== 'write_entry_notes') continue;
      let args = call.arguments;
      if (typeof args === 'string') {
        try { args = JSON.parse(args); } catch { continue; }
      }
      if (!args || typeof args !== 'object') continue;
      Object.assign(notes, notesFromArray(args.notes || args.items || []));
    }
    return notes;
  }

  async function loadNotes(opts = {}) {
    if (state.notes.loading) return;
    state.notes.loading = true;
    if (!opts.silent) render();
    try {
      const data = await invoke('ui.notes.list', {});
      state.notes.entries = data?.notes && typeof data.notes === 'object' ? data.notes : {};
      state.notes.file = data?.path || state.notes.file;
      state.notes.error = '';
    } catch (error) {
      state.notes.error = `读取说明文件失败：${error instanceof Error ? error.message : String(error)}`;
    } finally {
      state.notes.loading = false;
      if (!opts.silent) render();
    }
  }

  async function collectNoteTargets(limit = 200, includeExisting = false) {
    let items = [];
    if (state.view === 'browse') items = state.browse.items || [];
    else if (state.view === 'analysis') items = state.analysis.items || [];
    else if (state.view === 'home') items = state.home.recent || [];
    if (!items.length && state.status?.jobId) {
      const directoryPath = state.view === 'analysis' ? state.analysis.path : state.view === 'browse' ? state.browse.dirPath : (state.status.rootPath || '/');
      const data = await invoke('ui.scan.files', { jobId: state.status.jobId, mode: 'directory', directoryPath, sortBy: 'name', limit: Math.max(limit, 40) });
      items = data.items || [];
    }
    return items.filter(item => item?.path && (includeExisting || !state.notes.entries[item.path]?.text)).slice(0, limit);
  }

  async function generateNotesForItems(items, automatic = false, force = false) {
    if (state.notes.generating) return;
    const candidates = (items || []).filter(item => {
      if (!item?.path) return false;
      if (!force && state.notes.entries[item.path]?.text) return false;
      if (automatic && state.notes.attempted.has(item.path)) return false;
      return true;
    });
    if (!candidates.length) {
      if (!automatic) { state.notes.error = ''; state.notes.status = '当前列表没有需要新生成说明的项目。'; render(); }
      return;
    }
    if (automatic) for (const item of candidates) state.notes.attempted.add(item.path);
    state.notes.generating = true;
    state.notes.stopRequested = false;
    state.notes.activeHandleId = '';
    state.notes.error = '';
    state.notes.status = `正在为 ${candidates.length} 个项目生成说明…`;
    render();
    let totalAdded = 0;
    let totalSaved = Object.keys(state.notes.entries).length;
    try {
      if (!state.ai.ready) await loadAiSettings();
      if (state.notes.stopRequested) { state.notes.status = '已停止生成说明。'; return; }
      if (!state.ai.ready) throw new Error(state.ai.error || '请先读取可用的 AI 供应商和模型。');
      const systemPrompt = '你是容器空间管理插件的说明生成助手。根据提供的路径、名称、类型、分类、大小和所在目录，为每个文件或文件夹写一条不超过 32 个汉字的中文用途说明。只写可能的用途或内容特征，不要编造确认事实，不要给删除指令，不要提及这些规则。必须调用 write_entry_notes 工具提交所有结果；如果无法调用工具，再只返回一个 JSON 对象（键是给定 path，值是说明字符串），不要输出 Markdown 代码块或额外文字。';
      const batchSize = 24;
      for (let start = 0; start < candidates.length; start += batchSize) {
        if (state.notes.stopRequested) { state.notes.status = '已停止生成说明。'; return; }
        const batch = candidates.slice(start, start + batchSize);
        state.notes.status = `正在生成说明（${start + 1}-${start + batch.length} / ${candidates.length}）…`;
        render();
        let handleId = '';
        try {
          const payload = batch.map(item => ({
            path: item.path, name: item.name, kind: item.kind,
            type: entryType(item), category: categoryLabel(item.category),
            size: formatBytes(item.size || 0), parent: item.parentPath || ''
          }));
          const created = await window.aicode.model.create({ providerId: state.ai.providerId, model: state.ai.model, systemPrompt, params: { maxOutputTokens: Math.min(4000, 400 + batch.length * 100) } });
          handleId = typeof created.handle === 'string' ? created.handle : created.handle?.id;
          if (!handleId) throw new Error('模型句柄创建失败。');
          state.notes.activeHandleId = handleId;
          const result = await window.aicode.model.stream({
            handleId,
            tools: [NOTE_TOOL],
            messages: [{ role: 'user', content: `请为下面 ${payload.length} 个项目写说明，优先调用 write_entry_notes 工具提交，否则返回 path 到说明的 JSON 对象：${JSON.stringify(payload)}` }]
          });
          if (state.notes.stopRequested || result?.status === 'cancelled') {
            state.notes.status = '已停止生成说明。';
            return;
          }
          if (result?.status && result.status !== 'success') throw new Error(result.error?.message || '模型请求失败。');
          const final = result?.final || {};
          let parsedMap = notesFromToolCalls(final.toolCalls || []);
          if (!Object.keys(parsedMap).length) parsedMap = parseNotesMap(final.content || '');
          if (!Object.keys(parsedMap).length) parsedMap = parseNotesMap(final.reasoning || '');
          if (!Object.keys(parsedMap).length) parsedMap = extractNotesFromText(final.content || '', batch);
          if (!Object.keys(parsedMap).length) parsedMap = extractNotesFromText(final.reasoning || '', batch);
          const pending = {};
          for (const item of batch) {
            const text = parsedMap[item.path];
            if (typeof text === 'string' && text.trim()) pending[item.path] = { text: text.trim().slice(0, 200), name: item.name, kind: item.kind };
          }
          if (!Object.keys(pending).length) {
            const snippet = String(final.content || final.reasoning || '').replace(/\s+/g, ' ').trim().slice(0, 100);
            throw new Error(`模型没有返回可用的说明${snippet ? `（响应片段：${snippet}）` : ''}`);
          }
          const saved = await invoke('ui.notes.save', { notes: pending, overwrite: force });
          const addedNotes = saved?.notes && typeof saved.notes === 'object' ? saved.notes : {};
          Object.assign(state.notes.entries, addedNotes);
          if (!Object.keys(addedNotes).length) {
            for (const [notePath, note] of Object.entries(pending)) if (!state.notes.entries[notePath]) state.notes.entries[notePath] = note;
          }
          state.notes.file = saved?.path || state.notes.file;
          totalAdded += saved?.added ?? Object.keys(pending).length;
          totalSaved = saved?.total ?? Object.keys(state.notes.entries).length;
        } finally {
          if (handleId) await window.aicode.model.close?.({ handleId }).catch(() => undefined);
          state.notes.activeHandleId = '';
        }
      }
      state.notes.status = `本次写入 ${totalAdded} 条，共保存 ${totalSaved} 条说明。`;
    } catch (error) {
      if (state.notes.stopRequested) state.notes.status = '已停止生成说明。';
      else state.notes.error = `生成说明失败：${error instanceof Error ? error.message : String(error)}`;
    } finally {
      state.notes.activeHandleId = '';
      state.notes.stopRequested = false;
      state.notes.generating = false;
      render();
    }
  }

  async function stopNotesGeneration() {
    if (!state.notes.generating) return;
    state.notes.stopRequested = true;
    state.notes.status = '正在停止生成…';
    render();
    if (state.notes.activeHandleId) {
      try { await window.aicode.model.close?.({ handleId: state.notes.activeHandleId }); } catch { /* 请求可能已结束 */ }
    }
  }

  function maybeAutoGenerateNotes() {
    if (!state.notes.auto || state.notes.generating || state.sheet || state.dialog || state.detailOpen) return;
    let items = [];
    if (state.view === 'browse') items = state.browse.items || [];
    else if (state.view === 'analysis') items = state.analysis.items || [];
    else if (state.view === 'home') items = state.home.recent || [];
    else return;
    const pending = items.filter(item => item?.path && !state.notes.entries[item.path]?.text && !state.notes.attempted.has(item.path));
    if (!pending.length) return;
    if (!state.ai.ready) {
      if (!state.ai.loading) void loadAiSettings();
      return;
    }
    void generateNotesForItems(pending, true);
  }

  async function generateNotesFromCurrentList() {
    if (state.notes.generating) return;
    try {
      const targets = await collectNoteTargets(200);
      await generateNotesForItems(targets, false, false);
    } catch (error) {
      state.notes.error = `生成说明失败：${error instanceof Error ? error.message : String(error)}`;
      render();
    }
  }

  async function refreshCurrentListWithAiNotes() {
    if (state.notes.generating) return;
    if (!state.status?.jobId) { notify('当前没有可用的扫描结果'); return; }
    if (state.starting || isRunning()) { notify('扫描进行中，请稍候'); return; }
    try {
      if (state.view === 'browse') {
        if (state.browse.mode === 'directory') {
          await invoke('ui.scan.refreshDirectory', { jobId: state.status.jobId, directoryPath: state.browse.dirPath, force: true });
        }
        await loadBrowse({ silent: true, live: true });
      } else if (state.view === 'home') {
        await loadHome({ force: true });
      } else if (state.view === 'analysis') {
        await loadAnalysis({ silent: true });
      } else {
        notify('当前页面没有可补充说明的列表');
        return;
      }
      const targets = await collectNoteTargets(200, true);
      if (!targets.length) { notify('当前列表没有可补充说明的项目'); return; }
      notify(`正在由 AI 重新补充 ${targets.length} 项说明…`);
      await generateNotesForItems(targets, false, true);
      if (state.notes.error) notify(state.notes.error);
      else if (state.notes.status) notify(state.notes.status);
      render();
    } catch (error) {
      showError(error);
    }
  }

  let aiSettingsSeq = 0;

  async function loadAiSettings() {
    const seq = ++aiSettingsSeq;
    state.ai.loading = true;
    state.ai.error = '';
    render();
    try {
      const result = await window.aicode.model.listProviders();
      if (seq !== aiSettingsSeq) return;
      const providers = result.providers || [];
      const providerId = providers.find(item => item.id === (pagePrefs.aiProviderId || state.ai.providerId))?.id || providers[0]?.id;
      if (!providerId) throw new Error('AiCode 尚未配置可用的 AI 供应商。');
      const models = await window.aicode.model.listModels({ providerId });
      if (seq !== aiSettingsSeq) return;
      state.ai.providers = providers;
      state.ai.models = models.models || [];
      const modelIds = state.ai.models.map(item => item.id || item.name);
      const saved = providerId === pagePrefs.aiProviderId ? pagePrefs.aiModel : undefined;
      const preferred = saved || (providerId === state.ai.providerId ? state.ai.model : '');
      state.ai.providerId = providerId;
      state.ai.model = modelIds.includes(preferred) ? preferred : modelIds[0] || '';
      if (!state.ai.model) throw new Error('当前供应商没有可用模型。');
      state.ai.ready = true;
    } catch (error) {
      if (seq !== aiSettingsSeq) return;
      state.ai.ready = false;
      state.ai.error = error instanceof Error ? error.message : String(error);
    } finally {
      if (seq === aiSettingsSeq) {
        state.ai.loading = false;
        render();
        if (state.ai.ready && state.notes.auto) maybeAutoGenerateNotes();
      }
    }
  }

  async function analyzeSelectedWithAi() {
    if (!state.selected || !canManage()) return;
    if (!state.ai.ready) await loadAiSettings();
    if (!state.ai.ready) return;
    state.ai.loading = true;
    state.ai.analysis = '';
    render();
    try {
      const entry = state.selected;
      let context = { path: entry.path, name: entry.name, kind: entry.kind, category: entry.category, size: entry.size, allocatedBytes: entry.allocatedBytes, modifiedAt: formatDate(entry.modifiedAt), purpose: entry.purpose };
      if (entry.kind === 'directory') {
        const listing = await invoke('ui.scan.files', { jobId: state.status.jobId, mode: 'directory', directoryPath: entry.path, sortBy: 'size', limit: 100 });
        context = { ...context, childCount: listing.total, children: (listing.items || []).slice(0, 100).map(item => ({ name: item.name, kind: item.kind, category: item.category, size: item.size, modifiedAt: item.modifiedAt })) };
      } else if (entry.kind === 'file' && entry.size <= 64 * 1024) {
        const preview = await invoke('ui.files.preview', { jobId: state.status.jobId, path: entry.path });
        context.preview = preview.text?.slice(0, 12000) || '';
        context.previewTruncated = Boolean(preview.truncated);
      }
      const systemPrompt = '你是容器空间管理中的只读分析助手。你只能根据提供的文件索引元数据和有限文本预览，说明文件或文件夹可能的用途、是否可能仍在使用、删除前需要确认的风险，以及建议的下一步检查。你不能声称已经确认文件正在或不在使用；不确定时必须明确说不确定。绝对不要执行、建议直接执行或请求任何删除、移动、重命名、命令、写入和权限操作。只输出中文分析，不调用工具。';
      const created = await window.aicode.model.create({ providerId: state.ai.providerId, model: state.ai.model, systemPrompt, params: { maxOutputTokens: 700 } });
      const handleId = typeof created.handle === 'string' ? created.handle : created.handle?.id;
      if (!handleId) throw new Error('模型句柄创建失败。');
      try {
        const result = await window.aicode.model.stream({ handleId, messages: [{ role: 'user', content: `请只读分析以下容器项目：${JSON.stringify(context)}` }] });
        if (result?.status && result.status !== 'success') throw new Error(result.error?.message || '模型请求失败。');
        state.ai.analysis = result?.final?.content || '模型没有返回分析内容。';
      } finally {
        await window.aicode.model.close({ handleId }).catch(() => undefined);
      }
    } catch (error) {
      state.ai.analysis = `AI 分析失败：${error instanceof Error ? error.message : String(error)}`;
    } finally {
      state.ai.loading = false;
      render();
    }
  }

  async function refreshBrowseCurrentDirectory() {
    if (!state.status?.jobId) { notify('当前没有可刷新的扫描结果'); return; }
    if (state.starting || isRunning()) { notify('扫描进行中，请稍候'); return; }
    const directoryPath = state.browse.mode === 'directory'
      ? state.browse.dirPath
      : (state.status.rootPath || '/');
    try {
      const result = await invoke('ui.scan.refreshDirectory', {
        jobId: state.status.jobId, directoryPath, force: true
      });
      await loadBrowse({ silent: true, live: true });
      notify(result?.changed ? '当前目录已刷新' : '当前目录没有变化');
    } catch (error) {
      showError(error);
    }
  }

  async function refreshCurrentRoot() {
    if (state.starting || isRunning()) { notify('扫描正在进行，请稍候'); return; }
    if (subpage()) { closeAllOverlays(); render(); }
    await rescanAndRefresh('/');
  }

  async function rescanAndRefresh(rootPath, opts = {}) {
    const root = rootPath || state.status?.rootPath || '/';
    const started = await startScan(root, { silent: true });
    if (!started) return;
    if (state.view === 'home') {
      await loadHome({ force: true });
      render();
    } else if (state.view === 'browse') {
      if (opts.preferDirectory && withinPath(opts.preferDirectory, started.rootPath)) {
        setBrowseState('directory', { path: opts.preferDirectory, sortBy: 'name' });
      } else if (state.browse.mode === 'directory' && !withinPath(state.browse.dirPath, started.rootPath)) {
        state.browse.dirPath = defaultBrowseRoot();
      }
      state.browse.error = '';
      state.browse.loading = true;
      state.browse.items = [];
      state.browse.total = 0;
      state.browse.offset = 0;
      state.browse.more = false;
      render();
      await loadBrowse();
    } else if (state.view === 'analysis') {
      if (opts.preferDirectory && withinPath(opts.preferDirectory, started.rootPath)) state.analysis.path = opts.preferDirectory;
      else if (!withinPath(state.analysis.path, started.rootPath)) state.analysis.path = started.rootPath;
      state.analysis.revision = null;
      state.analysis.loading = true;
      state.analysis.error = '';
      state.analysis.items = [];
      state.analysis.total = 0;
      state.analysis.offset = 0;
      state.analysis.more = false;
      state.analysis.overview = null;
      render();
      await loadAnalysis();
    } else if (state.view === 'trash') {
      state.trash.items = [];
      state.trash.loaded = false;
      state.trash.loading = false;
      state.trash.error = '';
      render();
    } else {
      render();
    }
  }

  async function switchView(view) {
    closeAllOverlays();
    clearSelection();
    clearTrashSelection();
    if (view === 'chat') {
      state.view = 'chat';
      state.chat.scrollToEnd = true;
      state.chat.atBottom = true;
      state.chat.showJumpBottom = false;
      render();
      if (!state.ai.ready && !state.ai.loading) void loadAiSettings();
      updateScanChip();
      return;
    }
    if (view === 'home') {
      state.view = 'home';
      render();
      await loadHome({ force: true });
      updateScanChip();
      if (isRunning()) schedulePoll(0);
      return;
    }
    if (view === 'browse') {
      state.view = 'browse';
      const root = state.status?.rootPath || '/';
      const target = state.browse.dirPath && withinPath(state.browse.dirPath, root) ? state.browse.dirPath : defaultBrowseRoot();
      if (state.status?.jobId && state.browse.mode === 'directory' && target === state.browse.dirPath && state.browse.items.length && !state.browse.searchOpen) {
        render();
        await loadBrowse({ silent: true });
        if (isRunning()) schedulePoll(0);
        return;
      }
      setBrowseState('directory', { path: target, keepSort: false, sortBy: 'name' });
      if (!state.status || !state.status.jobId) {
        render();
        await startScan(root, { silent: true });
        setBrowseState('directory', { path: defaultBrowseRoot(), sortBy: 'name' });
        render();
        await loadBrowse();
        return;
      }
      render();
      await loadBrowse();
      if (isRunning()) schedulePoll(0);
      return;
    }
    if (view === 'analysis') {
      state.view = 'analysis';
      const root = state.status?.rootPath || '/';
      if (!state.analysis.path || !withinPath(state.analysis.path, root)) state.analysis.path = root;
      state.analysis.revision = null;
      render();
      if (!state.status || !state.status.jobId) {
        await startScan(root, { silent: true });
        state.analysis.path = state.status?.rootPath || root;
        render();
      }
      await loadAnalysis();
      if (isRunning()) schedulePoll(0);
      return;
    }
    if (view === 'trash') {
      state.view = 'trash';
      state.trash.loaded = false;
      state.trash.loading = false;
      state.trash.error = '';
      render();
      if (canManage()) await loadTrash();
      else if (isRunning()) schedulePoll(0);
    }
  }

  async function enterBrowseMode(mode, opts = {}) {
    const inline = mode === 'directory' && state.view === 'browse' && state.browse.mode === 'directory'
      && !subpage() && Boolean(document.getElementById('browse-path-row'));
    const keepItems = mode === 'directory' && state.view === 'browse' && state.browse.mode === 'directory'
      && Boolean(state.browse.items?.length);
    closeAllOverlays();
    clearSelection();
    state.view = 'browse';
    const root = state.status?.rootPath || '/';
    if (!state.status || !state.status.jobId) {
      render();
      await startScan(root, { silent: true });
    }
    if (mode === 'directory' && opts.path && !withinPath(opts.path, state.status?.rootPath || '/')) {
      render();
      await startScan('/', { silent: true });
    }
    setBrowseState(mode, { ...opts, keepItems });
    if (inline && updateBrowsePathRow()) {
      window.scrollTo?.(0, 0);
    } else {
      render();
    }
    await loadBrowse({ silent: keepItems });
    if (isRunning()) schedulePoll(0);
  }

  async function navigateBrowseDirectory(pathname, opts = {}) {
    if (!pathname) return;
    const root = state.status?.rootPath || '/';
    const target = pathResolve(pathname);
    if (!withinPath(target, root)) {
      await enterBrowseMode('directory', { path: root, sortBy: opts.sortBy || 'name', keepSort: opts.keepSort });
      return;
    }
    const browsingDirectory = state.view === 'browse' && state.browse.mode === 'directory';
    const inline = browsingDirectory && !subpage() && Boolean(document.getElementById('browse-path-row'));
    const keepItems = browsingDirectory && Boolean(state.browse.items?.length);
    closeAllOverlays();
    clearSelection();
    state.view = 'browse';
    setBrowseState('directory', { path: target, sortBy: opts.sortBy || 'name', keepSort: opts.keepSort, keepItems });
    if (inline && updateBrowsePathRow()) {
      window.scrollTo?.(0, 0);
    } else {
      render();
    }
    await loadBrowse({ silent: keepItems });
    if (isRunning()) schedulePoll(0);
  }

  function openCategory(category) {
    void enterBrowseMode('category', { category });
  }

  function openQuickTool(tool) {
    if (tool === 'empty' || tool === 'large' || tool === 'cache') {
      void enterBrowseMode(tool);
    }
  }

  function openSearch() {
    closeAllOverlays();
    if (state.view === 'browse' && state.browse.searchOpen) {
      state.pendingFocus = 'browse-search-input';
      render();
      return;
    }
    state.view = 'browse';
    setBrowseState('search', { query: '' });
    state.browse.loading = false;
    state.pendingFocus = 'browse-search-input';
    render();
  }

  function closeSearch() {
    clearSearchTimer();
    const dir = withinPath(state.browse.dirPath, state.status?.rootPath || '/') ? state.browse.dirPath : defaultBrowseRoot();
    setBrowseState('directory', { path: dir, sortBy: 'name' });
    render();
    void loadBrowse();
  }

  function openSheet(type) {
    if (!['sort', 'location', 'create', 'customize', 'settings', 'about'].includes(type)) return;
    const current = state.sheet;
    const parent = type !== 'settings' && current?.type === 'settings' && current.section ? { type: 'settings', section: current.section } : null;
    resetViewer();
    state.detailOpen = false;
    state.selected = null;
    state.dialog = null;
    state.sheet = { type, ...(parent ? { parent } : {}) };
    render();
    if (type === 'settings' && pagePrefs.aiProviderId && !state.ai.ready && !state.ai.loading) void loadAiSettings();
  }

  function openSettingsSection(section) {
    if (!SETTINGS_SECTIONS.some(item => item.key === section)) return;
    state.sheet = { type: 'settings', section };
    render();
    if (section === 'ai' && pagePrefs.aiProviderId && !state.ai.ready && !state.ai.loading) void loadAiSettings();
  }

  function closeSheet() {
    if (state.sheet?.type === 'settings' && state.sheet.section) {
      state.sheet = { type: 'settings' };
    } else {
      state.sheet = state.sheet?.parent || null;
    }
    render();
    maybeAutoGenerateNotes();
  }

  function closeDialog() {
    if (state.dialog?.busy) return;
    state.dialog = null;
    render();
  }

  function closeDetail() {
    resetViewer();
    state.detailOpen = false;
    state.selected = null;
    render();
  }

  function openDetail(entry, opts = {}) {
    if (!entry) return;
    clearSelection();
    state.ai.analysis = '';
    stopThumbnails();
    resetViewer();
    state.sheet = null;
    state.dialog = null;
    state.selected = entry;
    state.detailOpen = true;
    state.autoRead = Boolean(opts.autoView);
    const kind = viewerTypeFor(entry);
    if (state.autoRead && canManage() && kind) {
      state.viewer = {
        ...emptyViewer(), jobId: state.status.jobId, path: entry.path, type: kind,
        status: 'loading', size: entry.size, totalBytes: entry.size, progress: 0
      };
    }
    render();
    if (state.autoRead && canManage() && kind) {
      void loadViewer();
    }
  }

  function openDetailByPath(pathname) {
    const entry = findEntry(pathname);
    if (entry) openDetail(entry);
  }

  function openDialog(mode, options = {}) {
    if (mode !== 'rescan' && !canManage()) { notify('请等待扫描完成后再操作'); return; }
    if (mode === 'rescan' && (state.starting || isRunning())) { notify('扫描正在进行，请稍候'); return; }
    const entry = options.entry || null;
    const item = options.item || null;
    if (entry?.protected) { notify('受保护的目录不能修改'); return; }
    const labels = {
      rename: () => ({ message: `将“${entry.path}”重命名。`, value: entry.name }),
      move: () => {
        const index = entry.path.lastIndexOf('/');
        const directory = index <= 0 ? '/' : entry.path.slice(0, index);
        return { message: `选择目标目录，将“${entry.name}”移动到该目录并保留原名称。可点“浏览选择目录”选择。`, value: directory };
      },
      trash: () => ({ message: `将“${entry.path}”（${formatBytes(entry.size)}）移入同一文件系统中的隐藏回收站。此操作可恢复，但不会立即释放空间。`, value: '' }),
      restore: () => ({ message: `将“${item.originalPath}”恢复到原目录。若原路径已被占用，恢复会失败且回收项保留。`, value: '' }),
      purge: () => ({ message: `永久删除“${item.originalPath}”（${formatBytes(item.size)}）。该操作不可恢复。`, value: '' }),
      'trash-restore-selection': () => ({ message: `将把选中的 ${ids.length} 项恢复到各自原目录。若原路径已被占用，该项恢复会失败且保留在回收站。`, value: '' }),
      'trash-purge-selection': () => ({ message: `永久删除选中的 ${ids.length} 项。该操作不可恢复。`, value: '' }),
      'create-folder': () => ({ message: `在“${options.parentPath}”中新建文件夹。`, value: '' }),
      'create-file': () => ({ message: `在“${options.parentPath}”中新建空白文本文件。`, value: '' }),
      'selection-move': () => ({ message: `选择目标目录，将选中的 ${paths.length} 项移动到该目录，保留各项目名称。可点“浏览选择目录”选择。`, value: state.browse.mode === 'directory' ? state.browse.dirPath : (state.status?.rootPath || '/') }),
      'selection-trash': () => ({ message: `将选中的 ${paths.length} 项移入同一文件系统中的隐藏回收站。此操作可恢复，不会立即释放空间。`, value: '' }),
      'clean-empty': () => ({ message: `将把当前空目录列表中的 ${formatCount(state.browse.cleanup?.count || state.browse.total || 0)} 个空目录移到各自目录旁的隐藏回收站。只会移入执行时确实为空的目录，含文件的目录会跳过；移入后可在回收站恢复，永久删除需到回收站确认。`, value: '' }),
      'clean-cache': () => {
        const cleanup = state.browse.cleanup || { count: state.browse.total || 0, bytes: 0, unknown: 0 };
        const size = cleanup.bytes || cleanup.unknown ? `，${cleanup.unknown ? '已知 ' : ''}${formatBytes(cleanup.bytes || 0)}${cleanup.unknown ? `（${formatCount(cleanup.unknown)} 项快扫未展开）` : ''}` : '';
        return { message: `将把 ${formatCount(cleanup.count || 0)} 个缓存目录及其内容移到各自目录旁的隐藏回收站${size}。不会立即永久删除，可在回收站恢复，或确认后永久删除。`, value: '' };
      },
      rescan: () => ({ message: '从容器根目录 / 重新扫描并替换当前索引，扫描期间文件列表只读。', value: '' })
    };
    const paths = Array.isArray(options.paths) ? options.paths : [];
    const ids = Array.isArray(options.ids) ? options.ids : [];
    const details = labels[mode]();
    state.sheet = null;
    state.dialog = {
      mode, entry, item, parentPath: options.parentPath || '', paths, ids, jobId: state.status.jobId,
      value: details.value, message: details.message, error: '', busy: false
    };
    if (mode === 'rename' || mode === 'move' || mode === 'selection-move' || mode === 'purge' || mode === 'trash-purge-selection' || mode === 'create-folder' || mode === 'create-file') {
      state.pendingFocus = 'dialog-input';
    }
    render();
  }

  function updateDialogConfirm() {
    const d = state.dialog;
    if (!d) return;
    const button = app.querySelector('[data-action="confirm-dialog"]');
    if (button) button.disabled = d.busy || !dialogReady(d);
  }

  function parentDirectories(paths, extraDir = '') {
    const dirs = new Set();
    for (const pathname of paths || []) {
      if (typeof pathname !== 'string' || !pathname.startsWith('/')) continue;
      const index = pathname.lastIndexOf('/');
      dirs.add(index <= 0 ? '/' : pathname.slice(0, index));
    }
    if (typeof extraDir === 'string' && extraDir.startsWith('/')) {
      const trimmed = extraDir.length > 1 ? extraDir.replace(/\/+$/, '') : '/';
      dirs.add(trimmed || '/');
    }
    return [...dirs];
  }

  async function refreshDirectoriesForPaths(jobId, paths, extraDir = '') {
    for (const directoryPath of parentDirectories(paths, extraDir)) {
      try {
        await invoke('ui.scan.refreshDirectory', { jobId, directoryPath, force: true });
      } catch { /* 目录可能同时被移除 */ }
    }
  }

  async function reloadCurrentViewAfterMutation() {
    render();
    if (state.view === 'analysis') await loadAnalysis();
    else if (state.view === 'browse') await loadBrowse({ silent: true, live: true });
    else if (state.view === 'home') await loadHome({ force: true });
    else if (state.view === 'trash') await loadTrash();
  }

  async function batchTrashSelection(jobId, paths) {
    const done = [];
    const failures = [];
    for (const pathname of paths) {
      try {
        await invoke('ui.files.trash', { jobId, path: pathname });
        done.push(pathname);
      } catch (error) {
        failures.push({ path: pathname, message: error instanceof Error ? error.message : String(error) });
      }
    }
    return { done, failures };
  }

  async function batchMoveSelection(jobId, paths, destinationDir) {
    const directory = destinationDir.trim();
    if (!directory.startsWith('/')) throw new Error('目标目录必须是绝对路径。');
    const done = [];
    const failures = [];
    for (const pathname of paths) {
      const name = pathname.slice(pathname.lastIndexOf('/') + 1) || pathname;
      const destinationPath = directory === '/' ? `/${name}` : `${directory.replace(/\/+$/, '')}/${name}`;
      try {
        await invoke('ui.files.move', { jobId, path: pathname, destinationPath });
        done.push(pathname);
      } catch (error) {
        failures.push({ path: pathname, message: error instanceof Error ? error.message : String(error) });
      }
    }
    return { done, failures };
  }

  async function confirmDialog() {
    const d = state.dialog;
    if (!d || d.busy || d.jobId !== state.status.jobId) return;
    if (d.mode !== 'rescan' && !canManage()) return;
    const input = document.getElementById('dialog-input');
    if (input && ['rename', 'move', 'selection-move', 'purge', 'trash-purge-selection', 'create-folder', 'create-file'].includes(d.mode)) d.value = input.value;
    if (!dialogReady(d)) return;
    d.busy = true;
    d.error = '';
    render();
    try {
      if (d.mode === 'rename') await invoke('ui.files.rename', { jobId: d.jobId, path: d.entry.path, name: d.value.trim() });
      else if (d.mode === 'move') {
        const directory = d.value.trim();
        if (!directory.startsWith('/')) throw new Error('目标目录必须是绝对路径。');
        const destinationPath = directory === '/' ? `/${d.entry.name}` : `${directory.replace(/\/+$/, '')}/${d.entry.name}`;
        await invoke('ui.files.move', { jobId: d.jobId, path: d.entry.path, destinationPath });
      }
      else if (d.mode === 'trash') await invoke('ui.files.trash', { jobId: d.jobId, path: d.entry.path });
      else if (d.mode === 'restore') await invoke('ui.trash.restore', { jobId: d.jobId, id: d.item.id });
      else if (d.mode === 'purge') await invoke('ui.trash.purge', { jobId: d.jobId, id: d.item.id });
      else if (d.mode === 'create-folder') await invoke('ui.files.create', { jobId: d.jobId, parentPath: d.parentPath, name: d.value.trim(), kind: 'folder' });
      else if (d.mode === 'create-file') await invoke('ui.files.create', { jobId: d.jobId, parentPath: d.parentPath, name: d.value.trim(), kind: 'file' });
      else if (d.mode === 'rescan') { d.busy = false; state.dialog = null; render(); await refreshCurrentRoot(); return; }
      else if (d.mode === 'clean-empty' || d.mode === 'clean-cache') {
        const isCache = d.mode === 'clean-cache';
        const result = await invoke(isCache ? 'ui.files.cleanCache' : 'ui.files.cleanEmpty', { jobId: d.jobId });
        const donePaths = Array.isArray(result?.done) ? result.done : [];
        const failures = Array.isArray(result?.failures) ? result.failures : [];
        resetViewer();
        state.dialog = null;
        state.detailOpen = false;
        state.selected = null;
        clearSelection();
        const failureText = failures.length ? `，${failures.length} 项失败：${failures[0].message || '未知原因'}` : '';
        if (donePaths.length) {
          const movedBytes = isCache ? result?.movedBytes || 0 : 0;
          const unknown = isCache ? result?.unknown || 0 : 0;
          state.cleanupNotice = { kind: isCache ? 'cache' : 'empty', count: donePaths.length, bytes: movedBytes, unknown };
        }
        if (isCache) {
          const moved = result?.movedBytes || 0;
          const unknown = result?.unknown || 0;
          const sizeText = moved || unknown ? `，${unknown ? '已统计约 ' : '约 '}${formatBytes(moved)}${unknown ? `（${formatCount(unknown)} 项未展开）` : ''}` : '';
          notify(`已把 ${formatCount(donePaths.length)} 个缓存目录移入回收站${sizeText}${failureText}，请到回收站确认永久删除。`);
        } else {
          notify(`已把 ${formatCount(donePaths.length)} 个空目录移入回收站${failureText}，请到回收站确认永久删除。`);
        }
        await refreshDirectoriesForPaths(d.jobId, donePaths);
        await reloadCurrentViewAfterMutation();
        render();
        return;
      }
      if (d.mode === 'trash-restore-selection' || d.mode === 'trash-purge-selection') {
        const ids = Array.isArray(d.ids) ? d.ids : [];
        const done = [];
        const failures = [];
        const restoredPaths = [];
        for (const id of ids) {
          try {
            if (d.mode === 'trash-restore-selection') {
              const restored = await invoke('ui.trash.restore', { jobId: d.jobId, id });
              if (restored?.originalPath) restoredPaths.push(restored.originalPath);
            } else {
              await invoke('ui.trash.purge', { jobId: d.jobId, id });
            }
            done.push(id);
          } catch (error) {
            failures.push({ id, message: error instanceof Error ? error.message : String(error) });
          }
        }
        const doneSet = new Set(done);
        state.trash.items = state.trash.items.filter(item => !doneSet.has(item.id));
        resetViewer();
        state.dialog = null;
        state.detailOpen = false;
        state.selected = null;
        clearTrashSelection();
        if (restoredPaths.length) await refreshDirectoriesForPaths(d.jobId, restoredPaths);
        const failedText = failures.length ? `，${failures.length} 项失败：${failures[0].message}` : '';
        notify(`${d.mode === 'trash-restore-selection' ? '已恢复' : '已永久删除'} ${done.length} 项${failedText}。`);
        render();
        return;
      }
      if (d.mode === 'selection-move' || d.mode === 'selection-trash') {
        const paths = Array.isArray(d.paths) ? d.paths : [];
        const result = d.mode === 'selection-move'
          ? await batchMoveSelection(d.jobId, paths, d.value)
          : await batchTrashSelection(d.jobId, paths);
        const mode = d.mode;
        resetViewer();
        state.dialog = null;
        state.detailOpen = false;
        state.selected = null;
        clearSelection();
        const failedText = result.failures.length ? `，${result.failures.length} 项失败：${result.failures[0].message}` : '';
        notify(`${mode === 'selection-move' ? '已移动' : '已移入回收站'} ${result.done.length} 项${failedText}。`);
        await refreshDirectoriesForPaths(d.jobId, paths, mode === 'selection-move' ? d.value.trim() : '');
        await reloadCurrentViewAfterMutation();
        render();
        return;
      }
      const mode = d.mode;
      resetViewer();
      state.dialog = null;
      state.detailOpen = false;
      state.selected = null;
      if (mode === 'restore' || mode === 'purge') {
        const message = mode === 'restore' ? '已恢复到原目录。' : '已永久删除。';
        state.trash.items = state.trash.items.filter(item => item.id !== d.item.id);
        if (state.trashSelection.active) {
          state.trashSelection.ids = state.trashSelection.ids.filter(id => id !== d.item.id);
          if (!state.trashSelection.ids.length) state.trashSelection.active = false;
        }
        notify(message);
        render();
        return;
      }
      const message = {
        trash: '已移入回收站。', rename: '已重命名。', move: '已移动。',
        'create-folder': '文件夹已创建。', 'create-file': '文件已创建。'
      }[mode] || '操作完成。';
      notify(message);
      if (mode === 'trash') {
        await refreshDirectoriesForPaths(d.jobId, [d.entry.path]);
        await reloadCurrentViewAfterMutation();
        render();
        return;
      }
      const mutatedPaths = mode === 'rename' ? [d.entry.path]
        : mode === 'move' ? [d.entry.path] : [];
      const extraDirectory = mode === 'move' ? d.value.trim()
        : mode === 'create-folder' || mode === 'create-file' ? d.parentPath : '';
      await refreshDirectoriesForPaths(d.jobId, mutatedPaths, extraDirectory);
      await reloadCurrentViewAfterMutation();
    } catch (error) {
      d.busy = false;
      d.error = error instanceof Error ? error.message : String(error);
      render();
    }
  }

  function changeArchiveFolder(folder) {
    const viewer = state.viewer;
    if (!['archive', 'package'].includes(viewer.type)) return;
    viewer.folder = folder;
    viewer.archiveEntry = null;
    updateViewerDom();
  }

  function backToArchive() {
    const viewer = state.viewer;
    if (!viewer.archiveEntry) return;
    viewer.archiveEntry = null;
    updateViewerDom();
    const list = app.querySelector('.archive-list');
    if (list) list.scrollTop = viewer.listScroll || 0;
  }

  async function loadArchiveEntry(name) {
    const viewer = state.viewer;
    if (!canManage() || !['archive', 'package'].includes(viewer.type)) return;
    if (!viewer.entries.some(item => item.name === name && !item.directory)) return;
    viewer.listScroll = app.querySelector('.archive-list')?.scrollTop || 0;
    const pending = { name, loading: true };
    viewer.archiveEntry = pending;
    updateViewerDom();
    try {
      const data = await invoke('ui.files.archiveEntry', { jobId: viewer.jobId, path: viewer.path, name });
      if (state.viewer !== viewer || viewer.archiveEntry !== pending) return;
      viewer.archiveEntry = { ...data, name, loading: false };
    } catch (error) {
      if (state.viewer !== viewer || viewer.archiveEntry !== pending) return;
      viewer.archiveEntry = { name, loading: false, supported: false, message: error instanceof Error ? error.message : String(error) };
    }
    updateViewerDom();
  }

  async function loadViewer(mode, offset = 0, notice = '') {
    const entry = state.selected;
    if (subpage() !== 'detail' || !canManage() || entry?.kind !== 'file') return;
    const kind = mode || viewerTypeFor(entry);
    const seq = ++viewerSeq;
    resetViewerUrl();
    if (state.videoFullscreen) unlockFullscreenOrientation();
    state.videoFullscreen = false;
    state.imageFullscreen = null;
    const args = { jobId: state.status.jobId, path: entry.path };
    const v = { ...emptyViewer(), ...args, type: kind, notice, status: 'loading', size: entry.size, totalBytes: entry.size };
    state.viewer = v;
    const valid = () => seq === viewerSeq && state.viewer === v && state.status?.jobId === args.jobId;
    const read = chunkReader(entry, valid);
    updateViewerDom();
    try {
      if (kind === 'document') {
        const data = await invoke('ui.files.documentView', args);
        if (!valid()) return;
        if (data.kind !== 'text') {
          const hint = entry.category === 'document' ? data.message : '无法识别为文本，已按原始字节显示。';
          return loadViewer('hex', 0, [notice, hint].filter(Boolean).join(' '));
        }
        v.format = data.format;
        v.text = data.text;
        v.truncated = data.truncated;
        v.message = data.message;
      } else if (kind === 'hex') {
        const last = Math.max(0, Math.ceil(entry.size / HEX_PAGE) - 1);
        v.offset = HEX_PAGE * Math.min(last, Math.max(0, Math.floor(offset / HEX_PAGE)));
        v.bytes = await read(v.offset, Math.min(HEX_PAGE, entry.size - v.offset));
      } else if (kind === 'archive' || kind === 'package') {
        const data = await invoke('ui.files.archiveView', args);
        v.format = data.format;
        v.entries = data.entries || [];
        v.total = data.total;
        v.truncated = data.truncated;
        v.supported = data.supported;
        v.message = data.message;
        v.folder = '';
      } else if (kind === 'video' && entry.size > VIEWER_LIMITS.video && canStreamMp4(entry)) {
        v.stream = true;
      } else if (kind !== 'pdf') {
        const blob = await mediaBlob(entry, read, VIEWER_LIMITS[kind], loaded => {
          if (!valid()) return;
          v.progress = loaded;
          if (loaded !== entry.size) updateViewerDom();
        });
        if (!valid()) return;
        v.blob = blob;
        activeViewerUrl = URL.createObjectURL(blob);
        v.url = activeViewerUrl;
      }
      if (!valid()) return;
      v.status = 'ready';
    } catch (error) {
      if (!valid()) return;
      v.status = 'error';
      v.error = error instanceof Error ? error.message : String(error);
    }
    updateViewerDom();
  }

  async function handleOpenEntry(pathname) {
    const entry = findEntry(pathname);
    if (!entry) return;
    if (entry.kind === 'directory') {
      if (state.view === 'analysis') {
        const root = state.status?.rootPath || '/';
        if (!withinPath(entry.path, root)) return;
        state.analysis.path = entry.path;
        state.analysis.items = [];
        state.analysis.total = 0;
        state.analysis.offset = 0;
        state.analysis.more = false;
        state.analysis.overview = null;
        state.analysis.revision = null;
        state.analysis.loading = true;
        state.analysis.error = '';
        await loadAnalysis();
        return;
      }
      await navigateBrowseDirectory(entry.path, { sortBy: 'name' });
      return;
    }
    openDetail(entry, { autoView: Boolean(viewerTypeFor(entry)) });
  }

  async function openDirectoryFromDetail(entry) {
    if (!entry || entry.kind !== 'directory') return;
    const wasAnalysis = state.view === 'analysis';
    closeAllOverlays();
    if (wasAnalysis) {
      state.analysis.path = entry.path;
      state.analysis.items = [];
      state.analysis.total = 0;
      state.analysis.offset = 0;
      state.analysis.more = false;
      state.analysis.overview = null;
      state.analysis.revision = null;
      state.analysis.loading = true;
      state.analysis.error = '';
      render();
      await loadAnalysis();
    } else {
      await navigateBrowseDirectory(entry.path, { sortBy: 'name' });
    }
  }

  async function setSort(sortBy, toggle = false) {
    if (!['name', 'size', 'allocated', 'modified', 'type'].includes(sortBy)) return;
    if (state.view === 'trash') {
      state.trash.reverse = toggle && state.trash.sortBy === sortBy && !state.trash.reverse;
      state.trash.sortBy = sortBy;
      render();
      return;
    }
    state.browse.reverse = toggle && state.browse.sortBy === sortBy && !state.browse.reverse;
    state.browse.sortBy = sortBy;
    state.browse.offset = 0;
    if (state.sheet) {
      state.sheet = null;
      render();
    }
    await loadBrowse({ silent: true });
  }

  function findTrashItem(id) {
    return state.trash.items.find(item => item.id === id) || null;
  }

  async function handleChooseLocation(pathname) {
    closeAllOverlays();
    const root = state.status?.rootPath || '/';
    if (!state.status || !state.status.jobId || !withinPath(pathname, root)) {
      state.view = 'browse';
      render();
      const started = await startScan('/', { silent: true });
      if (!started) return;
      const target = pathname;
      state.view = 'browse';
      setBrowseState('directory', { path: target, sortBy: 'name' });
      render();
      await loadBrowse();
      if (isRunning()) schedulePoll(0);
      return;
    }
    state.view = 'browse';
    setBrowseState('directory', { path: pathname, sortBy: 'name' });
    state.browse.loading = true;
    render();
    await loadBrowse();
  }

  function openTrashFromDrawer() {
    void switchView('trash');
  }

  async function handleClick(event) {
    if (event.target?.classList?.contains?.('chat-permission-mask')) {
      if (settleChatPermission('cancel')) render();
      return;
    }
    const target = event.target.closest('[data-action]');
    if (!target || target.disabled) return;
    const action = target.dataset.action;
    if (action === 'back') { back(); return; }
    if (state.starting && !['clear-error', 'close-sheet', 'close-detail', 'close-dialog', 'open-drawer'].includes(action)) return;
    if (action === 'open-drawer') { openSheet('settings'); return; }
    if (target.classList?.contains('bottom-nav-item') && action === `nav-${state.view}` &&
        (state.view !== 'browse' || state.browse.mode === 'directory')) return;
    if (action === 'nav-home') { void switchView('home'); return; }
    if (action === 'nav-browse') { void switchView('browse'); return; }
    if (action === 'nav-chat') { void switchView('chat'); return; }
    if (action === 'chat-send') { void sendChatMessage(); return; }
    if (action === 'chat-stop') { void stopChatGeneration(); return; }
    if (action === 'chat-jump-bottom') { scrollChatToBottom(); return; }
    if (action === 'chat-user-marker') { scrollChatToUserMessage(target.dataset.messageIndex); return; }
    if (action === 'chat-copy') {
      const item = state.chat.messages[Number(target.dataset.messageIndex)];
      copyChatText(item?.role === 'user' ? item.content : (item?.finalContent || item?.content || ''));
      return;
    }
    if (action === 'chat-task-toggle') {
      const item = state.chat.messages[Number(target.dataset.messageIndex)];
      if (item?.task) {
        const defaultExpanded = Boolean(item.live || ['stopped', 'error'].includes(item.taskState));
        const current = typeof item.expanded === 'boolean' ? item.expanded : defaultExpanded;
        item.expanded = !current;
        persistChatState();
        render();
      }
      return;
    }
    if (action === 'chat-thinking-toggle') {
      const item = state.chat.messages[Number(target.dataset.messageIndex)];
      const step = item?.steps?.[Number(target.dataset.stepIndex)];
      if (step?.kind === 'reasoning') {
        step.open = step.open === false;
        persistChatState();
        render();
      }
      return;
    }
    if (action === 'chat-tool-group-toggle') {
      const item = state.chat.messages[Number(target.dataset.messageIndex)];
      const step = item?.steps?.[Number(target.dataset.stepIndex)];
      if (step?.kind === 'tools') {
        step.open = step.open !== true;
        persistChatState();
        render();
      }
      return;
    }
    if (action === 'chat-tool-toggle') {
      const item = state.chat.messages[Number(target.dataset.messageIndex)];
      const step = item?.steps?.[Number(target.dataset.stepIndex)];
      const tool = step?.items?.[Number(target.dataset.toolIndex)];
      if (tool) {
        tool.open = tool.open !== true;
        persistChatState();
        render();
      }
      return;
    }
    if (action === 'chat-checkpoint-menu') {
      const c = state.chat;
      if (c.busy || c.checkpointBusy) { notify('请先停止当前回复再使用撤销'); return; }
      const index = Number(target.dataset.messageIndex);
      c.checkpointMenu = c.checkpointMenu === index ? null : index;
      render();
      return;
    }
    if (action === 'chat-checkpoint-apply') {
      const index = Number(target.dataset.messageIndex);
      void applyChatCheckpoint(index, target.dataset.checkpointAction);
      return;
    }
    if (action === 'chat-delete-confirm') { void confirmChatDeleteRequest(); return; }
    if (action === 'chat-delete-cancel') {
      if (settleChatDeleteConfirm({ confirmed: false, message: '用户取消了删除，未进入执行模式，未修改文件。' })) render();
      return;
    }
    if (action === 'chat-permission-allow') { if (settleChatPermission('allow')) render(); return; }
    if (action === 'chat-permission-deny') { if (settleChatPermission('deny')) render(); return; }
    if (action === 'chat-clear') { createNewChatSession(); return; }
    if (action === 'chat-mode-toggle') {
      const c = state.chat;
      if (c.busy) { notify('请先停止当前回复再切换模式'); return; }
      c.mode = c.mode === 'execute' ? 'readonly' : 'execute';
      persistChatState();
      notify(c.mode === 'execute' ? '已切换到执行模式：AI 请求修改时会弹窗请你授权，只移入回收站。' : '已切换到只读模式：AI 只能查看和分析，不会修改文件。');
      render();
      return;
    }
    if (action === 'chat-history-toggle') {
      state.chat.historyOpen = !state.chat.historyOpen;
      render();
      return;
    }
    if (action === 'chat-session') { switchChatSession(target.dataset.sessionId); return; }
    if (action === 'chat-session-delete') { deleteChatSession(target.dataset.sessionId); return; }
    if (action === 'drawer-trash') { openTrashFromDrawer(); return; }
    if (action === 'open-sheet') { openSheet(target.dataset.sheet); return; }
    if (action === 'open-settings-section') { openSettingsSection(target.dataset.section); return; }
    if (action === 'load-ai-settings') { void loadAiSettings(); return; }
    if (action === 'toggle-ai-notes-auto') {
      state.notes.auto = !state.notes.auto;
      void savePrefs({ aiNotesAuto: state.notes.auto });
      render();
      if (state.notes.auto) {
        if (!state.ai.ready && !state.ai.loading) void loadAiSettings();
        else maybeAutoGenerateNotes();
      }
      return;
    }
    if (action === 'toggle-notes-expanded') {
      state.notes.expanded = !state.notes.expanded;
      void savePrefs({ aiNotesExpanded: state.notes.expanded });
      render();
      return;
    }
    if (action === 'reset-column-order') {
      state.columnOrder = ['name', 'date', 'type', 'size'];
      void savePrefs({ columnOrder: state.columnOrder });
      render();
      return;
    }
    if (action === 'column-order-up' || action === 'column-order-down') {
      const key = target.dataset.column;
      const index = state.columnOrder.indexOf(key);
      const next = action === 'column-order-up' ? index - 1 : index + 1;
      if (index < 0 || next < 0 || next >= state.columnOrder.length) return;
      const order = [...state.columnOrder];
      [order[index], order[next]] = [order[next], order[index]];
      state.columnOrder = order;
      void savePrefs({ columnOrder: order });
      render();
      return;
    }
    if (action === 'generate-ai-notes') { void generateNotesFromCurrentList(); return; }
    if (action === 'ai-refresh-notes') { void refreshCurrentListWithAiNotes(); return; }
    if (action === 'stop-ai-notes') { void stopNotesGeneration(); return; }
    if (action === 'load-ai-notes') { void loadNotes(); return; }
    if (action === 'ai-analyze') { void analyzeSelectedWithAi(); return; }
    if (action === 'close-sheet') { closeSheet(); return; }
    if (action === 'close-detail') { closeDetail(); return; }
    if (action === 'close-dialog') { closeDialog(); return; }
    if (action === 'clear-error') { state.error = ''; updateToastDom(); return; }
    if (action === 'toggle-theme') {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      void savePrefs({ theme: state.theme });
      render();
      return;
    }
    if (action === 'set-optical-theme') {
      const theme = target.dataset.theme;
      if (!['rose', 'iris', 'ice', 'amber'].includes(theme)) return;
      state.opticalTheme = theme;
      if (opticalStage) opticalStage.theme = theme;
      void savePrefs({ opticalTheme: theme });
      render();
      return;
    }
    if (action === 'toggle-fast-scan') {
      state.fastScan = !state.fastScan;
      const fast = state.fastScan;
      void savePrefs({ fastScan: fast }).then(saved => {
        if (saved && state.fastScan === fast) notify(fast ? '已开启快速扫描，重新扫描后生效。' : '已切换为完整扫描，重新扫描后生效。');
      });
      render();
      return;
    }
    if (action === 'open-category') { openCategory(target.dataset.category); return; }
    if (action === 'quick-tool') { openQuickTool(target.dataset.tool); return; }
    if (action === 'clean-empty-all') { openDialog('clean-empty'); return; }
    if (action === 'clean-cache-all') { openDialog('clean-cache'); return; }
    if (action === 'cleanup-ai-analyze') { void analyzeCleanupWithAI(target.dataset.scope || state.browse.mode); return; }
    if (action === 'open-trash') { state.cleanupNotice = null; openTrashFromDrawer(); return; }
    if (action === 'dismiss-cleanup-notice') { state.cleanupNotice = null; render(); return; }
    if (action === 'storage-analysis' || action === 'open-analysis') { void switchView('analysis'); return; }
    if (action === 'open-recent') { void enterBrowseMode('recent'); return; }
    if (action === 'guide-open') { openGuide(); return; }
    if (action === 'guide-close' || action === 'guide-finish') { closeGuide(); return; }
    if (action === 'guide-next') { setGuideStep(state.guide.step + 1); return; }
    if (action === 'guide-prev') { setGuideStep(state.guide.step - 1); return; }
    if (action === 'guide-step') { setGuideStep(Number(target.dataset.guideStep)); return; }
    if (action === 'start-quick-scan' || action === 'start-full-scan') {
      void beginInitialScan(action === 'start-quick-scan');
      return;
    }
    if (action === 'rescan-top') { void refreshCurrentRoot(); return; }
    if (action === 'confirm-rescan') { openDialog('rescan'); return; }
    if (action === 'refresh-browse') { void refreshBrowseCurrentDirectory(); return; }
    if (action === 'exit-plugin') { try { await window.aicode?.ui?.close?.(); } catch (error) { showError(error); } return; }
    if (action === 'cancel-scan') { void cancelScan(); return; }
    if (action === 'expand-scan') { void continueFullScan(); return; }
    if (action === 'open-search') { openSearch(); return; }
    if (action === 'close-search') { closeSearch(); return; }
    if (action === 'browse-goto') { void navigateBrowseDirectory(target.dataset.path, { sortBy: 'name' }); return; }
    if (action === 'analysis-goto') {
      const p = target.dataset.path;
      if (!withinPath(p, state.status?.rootPath || '/')) return;
      state.analysis.path = p;
      state.analysis.items = [];
      state.analysis.total = 0;
      state.analysis.offset = 0;
      state.analysis.more = false;
      state.analysis.overview = null;
      state.analysis.revision = null;
      state.analysis.loading = true;
      state.analysis.error = '';
      render();
      void loadAnalysis();
      return;
    }
    if (action === 'browse-root' || action === 'analysis-root') {
      if (action === 'analysis-root') { state.analysis.path = state.status?.rootPath || '/'; state.analysis.revision = null; state.analysis.loading = true; render(); void loadAnalysis(); }
      else { void navigateBrowseDirectory(state.status?.rootPath || '/', { sortBy: 'name' }); }
      return;
    }
    if (action === 'clear-scope') { void enterBrowseMode('directory', { path: withinPath(state.browse.dirPath, state.status?.rootPath || '/') ? state.browse.dirPath : defaultBrowseRoot(), sortBy: 'name' }); return; }
    if (action === 'browse-prev' || action === 'browse-next') {
      const dir = action === 'browse-next' ? 1 : -1;
      if (dir < 0 && state.browse.offset === 0) return;
      if (dir > 0 && !state.browse.more) return;
      state.browse.offset = Math.max(0, state.browse.offset + dir * PAGE_SIZE);
      void loadBrowse({ silent: true });
      return;
    }
    if (action === 'analysis-prev' || action === 'analysis-next') {
      const dir = action === 'analysis-next' ? 1 : -1;
      if (dir < 0 && state.analysis.offset === 0) return;
      if (dir > 0 && !state.analysis.more) return;
      state.analysis.offset = Math.max(0, state.analysis.offset + dir * PAGE_SIZE);
      state.analysis.revision = null;
      void loadAnalysis({ silent: true });
      return;
    }
    if (action === 'open-entry') {
      if (state.selection.active) { toggleSelection(target.dataset.path); return; }
      if (Date.now() < suppressClickUntil) return;
      void handleOpenEntry(target.dataset.path);
      return;
    }
    if (action === 'open-entry-more') { openEntryMenu(target.dataset.path); return; }
    if (action === 'trash-item-open') {
      if (Date.now() < suppressClickUntil) return;
      const id = target.dataset.id;
      if (state.trashSelection.active) { toggleTrashSelection(id); return; }
      openTrashMenu(id);
      return;
    }
    if (action === 'open-trash-more') { openTrashMenu(target.dataset.id); return; }
    if (action === 'trash-start-select') { startTrashSelection(target.dataset.id); return; }
    if (action === 'trash-selection-exit') { clearTrashSelection(); render(); return; }
    if (action === 'trash-selection-all') {
      const items = state.trash.items || [];
      const all = items.length > 0 && items.every(item => state.trashSelection.ids.includes(item.id));
      state.trashSelection = { active: true, ids: all ? [] : items.map(item => item.id) };
      render();
      return;
    }
    if (action === 'trash-selection-restore') {
      const items = trashSelectedItems();
      if (!items.length || !canManage()) { notify('请选择要恢复的项目'); return; }
      openDialog('trash-restore-selection', { ids: items.map(item => item.id) });
      return;
    }
    if (action === 'trash-selection-purge') {
      const items = trashSelectedItems();
      if (!items.length || !canManage()) { notify('请选择要永久删除的项目'); return; }
      openDialog('trash-purge-selection', { ids: items.map(item => item.id) });
      return;
    }
    if (action === 'entry-menu-open') { const pathname = target.dataset.path || state.sheet?.path; state.sheet = null; void handleOpenEntry(pathname); return; }
    if (action === 'entry-menu-details') { const pathname = target.dataset.path || state.sheet?.path; state.sheet = null; openDetailByPath(pathname); return; }
    if (action === 'entry-menu-rename') { const entry = findEntry(target.dataset.path || state.sheet?.path); if (entry) openDialog('rename', { entry }); return; }
    if (action === 'entry-menu-move') { const entry = findEntry(target.dataset.path || state.sheet?.path); if (entry) openDialog('move', { entry }); return; }
    if (action === 'entry-menu-copy' || action === 'entry-menu-cut') {
      const pathname = target.dataset.path || state.sheet?.path;
      const entry = findEntry(pathname);
      if (!entry) return;
      if (!canManage() || entry.protected) { notify('请选择可操作的项目'); return; }
      setClipboardPaths(action === 'entry-menu-cut' ? 'cut' : 'copy', [pathname]);
      return;
    }
    if (action === 'entry-menu-trash') { const entry = findEntry(target.dataset.path || state.sheet?.path); if (entry) openDialog('trash', { entry }); return; }
    if (action === 'entry-menu-select') { startSelection(target.dataset.path || state.sheet?.path); return; }
    if (action === 'selection-exit') { clearSelection(); render(); return; }
    if (action === 'selection-all') {
      const items = state.browse.items || [];
      const all = items.length > 0 && items.every(item => state.selection.paths.includes(item.path));
      state.selection = { active: true, paths: all ? [] : items.map(item => item.path) };
      render();
      return;
    }
    if (action === 'selection-move' || action === 'selection-trash') {
      const entries = selectedBrowseEntries();
      if (!entries.length || !canManage() || entries.some(entry => entry.protected)) { notify('请选择可操作的项目'); return; }
      const paths = collapseSelectionPaths(entries.map(entry => entry.path));
      openDialog(action, { paths });
      return;
    }
    if (action === 'selection-copy') { setClipboard('copy'); return; }
    if (action === 'selection-cut') { setClipboard('cut'); return; }
    if (action === 'clipboard-paste') { void pasteClipboard(); return; }
    if (action === 'clipboard-clear') {
      if (state.clipboardBusy) return;
      state.clipboard = { mode: '', paths: [] };
      render();
      return;
    }
    if (action === 'detail-open-folder-item') { void openDirectoryFromDetail(state.selected); return; }
    if (action === 'browse-parent') { void enterBrowseMode('directory', { path: state.selected.parentPath }); return; }
    if (action === 'view-file') { void loadViewer(); return; }
    if (action === 'view-text') { void loadViewer('document'); return; }
    if (action === 'view-hex') { void loadViewer('hex', Number(target.dataset.offset || 0)); return; }
    if (action === 'archive-entry') { void loadArchiveEntry(target.dataset.name); return; }
    if (action === 'archive-folder') { changeArchiveFolder(target.dataset.folder); return; }
    if (action === 'archive-entry-back') { backToArchive(); return; }
    if (action === 'image-zoom') {
      if (Date.now() < suppressImageClickUntil) return;
      toggleImageZoom(target);
      return;
    }
    if (action === 'image-fullscreen') {
      if (Date.now() < suppressImageClickUntil) return;
      openImageFullscreen(target);
      return;
    }
    if (action === 'video-fullscreen') {
      setVideoFullscreen(!state.videoFullscreen);
      return;
    }
    if (action === 'rename') { openDialog('rename', { entry: state.selected }); return; }
    if (action === 'move') { openDialog('move', { entry: state.selected }); return; }
    if (action === 'trash') { openDialog('trash', { entry: state.selected }); return; }
    if (action === 'confirm-dialog') { void confirmDialog(); return; }
    if (action === 'picker-open') { void loadMovePickerDirectory(state.dialog?.value.trim()); return; }
    if (action === 'picker-goto') { void loadMovePickerDirectory(target.dataset.path); return; }
    if (action === 'picker-root') { void loadMovePickerDirectory(state.status?.rootPath || '/'); return; }
    if (action === 'picker-parent') {
      const current = state.dialog?.picker?.path || '';
      const rootPath = state.status?.rootPath || '/';
      if (!current || current === rootPath || current === '/') return;
      void loadMovePickerDirectory(current.slice(0, current.lastIndexOf('/')) || '/');
      return;
    }
    if (action === 'picker-choose') {
      const d = state.dialog;
      if (!d?.picker) return;
      d.value = d.picker.path;
      d.picker.open = false;
      render();
      return;
    }
    if (action === 'picker-close') {
      if (state.dialog?.picker) state.dialog.picker.open = false;
      render();
      return;
    }
    if (action === 'set-sort' || action === 'sort-column') {
      void setSort(target.dataset.sort, action === 'sort-column');
      return;
    }
    if (action === 'filter-category') {
      const category = target.dataset.category || '';
      state.sheet = null;
      if (category) void enterBrowseMode('category', { category, sortBy: state.browse.sortBy });
      else void enterBrowseMode('directory', { path: withinPath(state.browse.dirPath, state.status?.rootPath || '/') ? state.browse.dirPath : defaultBrowseRoot(), sortBy: state.browse.sortBy });
      return;
    }
    if (action === 'choose-location') { void handleChooseLocation(target.dataset.path); return; }
    if (action === 'create-type') {
      const kind = target.dataset.kind === 'file' ? 'file' : 'folder';
      const parentPath = createParentPath();
      state.sheet = null;
      openDialog(kind === 'folder' ? 'create-folder' : 'create-file', { parentPath });
      return;
    }
    if (action === 'toggle-quick-category') {
      const key = target.dataset.category;
      const index = state.quickHidden.indexOf(key);
      if (index >= 0) state.quickHidden.splice(index, 1); else state.quickHidden.push(key);
      void savePrefs({ quickHidden: [...state.quickHidden] });
      render();
      return;
    }
    if (action === 'reset-quick-categories') { state.quickHidden = []; void savePrefs({ quickHidden: [] }); render(); return; }
    if (action === 'refresh-trash') { if (canManage()) void loadTrash(); else if (!isRunning()) void refreshCurrentRoot(); return; }
    if (action === 'restore') { const item = findTrashItem(target.dataset.id); if (item) openDialog('restore', { item }); return; }
    if (action === 'purge') { const item = findTrashItem(target.dataset.id); if (item) openDialog('purge', { item }); return; }
    if (action === 'start-scan') { void refreshCurrentRoot(); return; }
  }

  app.addEventListener('click', event => { void handleClick(event); });
  const permissionOverlayRoot = document.getElementById('chat-permission-root');
  permissionOverlayRoot?.addEventListener?.('click', event => { void handleClick(event); });
  permissionOverlayRoot?.addEventListener?.('keydown', event => {
    if (event.key === 'Escape' && back()) event.preventDefault?.();
  });

  const IMAGE_MIN_ZOOM = 1;
  const IMAGE_MAX_ZOOM = 5;
  function clampImageZoom(value) {
    return Math.max(IMAGE_MIN_ZOOM, Math.min(IMAGE_MAX_ZOOM, value));
  }

  function ensureImageGesture(pan) {
    if (imageGesture?.pan === pan) return imageGesture;
    const stage = pan.querySelector?.('.image-zoom');
    imageGesture = { pan, stage, pointers: new Map(), zoom: 1, panX: 0, panY: 0, pinch: null, last: null, moved: false };
    return imageGesture;
  }

  function applyImageTransform(g) {
    if (!g?.pan || !g.stage) return;
    const zoom = clampImageZoom(g.zoom);
    g.zoom = zoom <= 1.01 ? 1 : zoom;
    if (g.zoom === 1) { g.panX = 0; g.panY = 0; }
    else {
      const box = g.pan.getBoundingClientRect?.();
      const viewW = box?.width || 0;
      const viewH = box?.height || 0;
      const contentW = (g.stage.offsetWidth || 0) * g.zoom;
      const contentH = (g.stage.offsetHeight || 0) * g.zoom;
      const maxX = Math.max(0, (contentW - viewW) / 2);
      const maxY = Math.max(0, (contentH - viewH) / 2);
      g.panX = Math.max(-maxX, Math.min(maxX, g.panX));
      g.panY = Math.max(-maxY, Math.min(maxY, g.panY));
    }
    g.stage.style.transform = g.zoom === 1 ? '' : `translate(${g.panX}px, ${g.panY}px) scale(${g.zoom})`;
    g.pan.classList.toggle('zoomed', g.zoom > 1);
    g.stage.setAttribute('aria-pressed', String(g.zoom > 1));
    const indicator = g.pan.querySelector?.('.image-zoom-indicator');
    if (indicator) indicator.textContent = `${Math.round(g.zoom * 100)}%`;
  }

  function toggleImageZoom(button) {
    const pan = button.closest?.('.image-pan');
    if (!pan) return;
    const g = ensureImageGesture(pan);
    if (g.zoom > 1) {
      g.zoom = 1;
      g.panX = 0;
      g.panY = 0;
    } else {
      const img = pan.querySelector?.('img');
      const displayed = img?.getBoundingClientRect?.().width || 0;
      const natural = img?.naturalWidth || 0;
      const fit = displayed > 0 && natural > 0 ? natural / displayed : 2.2;
      g.zoom = clampImageZoom(Math.max(1.6, Math.min(4, fit)));
      g.panX = 0;
      g.panY = 0;
    }
    g.moved = false;
    applyImageTransform(g);
  }

  function openImageFullscreen(button) {
    const pan = button.closest?.('.image-pan');
    if (!pan) return;
    const img = pan.querySelector?.('img');
    const canvas = pan.querySelector?.('canvas');
    const src = img?.currentSrc || img?.src || (canvas?.toDataURL ? canvas.toDataURL('image/png') : '');
    if (!src) return;
    state.imageFullscreen = { src };
    imageGesture = null;
    render();
    window.scrollTo?.(0, 0);
  }

  function fullscreenVideoSection() {
    return app.querySelector?.('#viewer-slot .media-viewer.is-fullscreen') || null;
  }

  function fitFullscreenVideo(section) {
    const video = section?.querySelector?.('video');
    if (!video) return;
    const box = section.getBoundingClientRect?.();
    if (!box || typeof getComputedStyle !== 'function') return;
    const cs = getComputedStyle(section);
    const availW = box.width - (Number.parseFloat(cs.paddingLeft) || 0) - (Number.parseFloat(cs.paddingRight) || 0);
    const availH = box.height - (Number.parseFloat(cs.paddingTop) || 0) - (Number.parseFloat(cs.paddingBottom) || 0);
    const vw = Number(video.videoWidth) || 0;
    const vh = Number(video.videoHeight) || 0;
    if (availW <= 0 || availH <= 0 || vw <= 0 || vh <= 0) {
      video.style.width = '';
      video.style.height = '';
      return;
    }
    const scale = Math.min(availW / vw, availH / vh);
    video.style.width = `${Math.max(1, Math.floor(vw * scale))}px`;
    video.style.height = `${Math.max(1, Math.floor(vh * scale))}px`;
  }

  function lockFullscreenOrientation(video) {
    const vw = Number(video?.videoWidth) || 0;
    const vh = Number(video?.videoHeight) || 0;
    if (!vw || !vh) return;
    const target = vw >= vh ? 'landscape' : 'portrait';
    try {
      if (window.screen?.orientation?.lock) {
        const result = window.screen.orientation.lock(target);
        result?.catch?.(() => {});
      } else {
        const fallback = window.screen?.lockOrientation || window.screen?.mozLockOrientation;
        fallback?.call(window.screen, target);
      }
    } catch { /* 宿主不支持方向锁定时跟随系统方向并按尺寸适配 */ }
  }

  function unlockFullscreenOrientation() {
    try {
      window.screen?.orientation?.unlock?.();
      window.screen?.unlockOrientation?.();
      window.screen?.mozUnlockOrientation?.();
    } catch { /* 忽略方向解锁失败 */ }
  }

  function bindFullscreenVideo(section) {
    const video = section?.querySelector?.('video');
    if (!video) return;
    if (!video.dataset.fullscreenFit) {
      video.dataset.fullscreenFit = '1';
      video.addEventListener?.('loadedmetadata', () => {
        if (fullscreenVideoSection() === section) {
          fitFullscreenVideo(section);
          lockFullscreenOrientation(video);
        }
      });
    }
    fitFullscreenVideo(section);
    lockFullscreenOrientation(video);
  }

  function refitFullscreenVideo() {
    const section = fullscreenVideoSection();
    if (section) fitFullscreenVideo(section);
  }

  window.addEventListener('resize', refitFullscreenVideo);
  window.addEventListener('orientationchange', refitFullscreenVideo);

  function setVideoFullscreen(enabled) {
    const want = Boolean(enabled);
    if (state.videoFullscreen === want) return;
    state.videoFullscreen = want;
    const section = app.querySelector('#viewer-slot .media-viewer');
    if (!section) return;
    section.classList.toggle('is-fullscreen', want);
    const button = section.querySelector('[data-action="video-fullscreen"]');
    if (button) {
      button.setAttribute('aria-pressed', String(want));
      button.setAttribute('aria-label', want ? '退出全屏播放' : '全屏播放');
      button.innerHTML = `${icon(want ? 'close' : 'expand')}${want ? '退出全屏' : '全屏播放'}`;
    }
    const video = section.querySelector('video');
    if (want) {
      bindFullscreenVideo(section);
      fitFullscreenVideo(section);
      const played = video?.play?.();
      played?.catch?.(() => {});
    } else {
      unlockFullscreenOrientation();
      if (video?.style) { video.style.width = ''; video.style.height = ''; }
    }
  }

  function imagePinchBaseline(g) {
    const [a, b] = [...g.pointers.values()];
    const box = g.pan.getBoundingClientRect?.();
    const cx = (box?.left || 0) + (box?.width || 0) / 2;
    const cy = (box?.top || 0) + (box?.height || 0) / 2;
    g.pinch = {
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      cx: (a.x + b.x) / 2 - cx, cy: (a.y + b.y) / 2 - cy,
      zoom: g.zoom, panX: g.panX, panY: g.panY
    };
    g.last = null;
  }

  function endImagePointer(event) {
    const g = imageGesture;
    if (!g) return;
    const id = event.pointerId ?? 1;
    if (!g.pointers.has(id)) return;
    g.pointers.delete(id);
    if (g.moved) suppressImageClickUntil = Date.now() + 600;
    if (g.pointers.size === 0) {
      g.pinch = null;
      g.last = null;
      g.moved = false;
      if (g.zoom > 1) applyImageTransform(g);
      return;
    }
    if (g.pointers.size === 1) {
      const [remaining] = [...g.pointers.values()];
      g.pinch = null;
      g.last = { x: remaining.x, y: remaining.y };
    }
  }

  app.addEventListener('pointerdown', event => {
    const pan = event.target.closest?.('.image-pan');
    if (!pan || subpage() !== 'detail') return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const g = ensureImageGesture(pan);
    g.pointers.set(event.pointerId ?? 1, { x: event.clientX, y: event.clientY });
    try { pan.setPointerCapture?.(event.pointerId); } catch { /* 合成事件或指针已释放时忽略 */ }
    if (g.pointers.size === 1) {
      g.pinch = null;
      g.last = { x: event.clientX, y: event.clientY };
      g.moved = false;
    } else if (g.pointers.size === 2) {
      imagePinchBaseline(g);
      g.moved = true;
      event.preventDefault?.();
    }
  });

  app.addEventListener('pointermove', event => {
    const g = imageGesture;
    if (!g || !g.pointers.has(event.pointerId ?? 1)) return;
    g.pointers.set(event.pointerId ?? 1, { x: event.clientX, y: event.clientY });
    if (g.pointers.size >= 2) {
      if (!g.pinch) imagePinchBaseline(g);
      const [a, b] = [...g.pointers.values()];
      const box = g.pan.getBoundingClientRect?.();
      const cx = (box?.left || 0) + (box?.width || 0) / 2;
      const cy = (box?.top || 0) + (box?.height || 0) / 2;
      const midX = (a.x + b.x) / 2 - cx;
      const midY = (a.y + b.y) / 2 - cy;
      const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const zoom = clampImageZoom(g.pinch.zoom * distance / g.pinch.distance);
      const ratio = zoom / g.pinch.zoom;
      g.zoom = zoom;
      g.panX = midX - (g.pinch.cx - g.pinch.panX) * ratio;
      g.panY = midY - (g.pinch.cy - g.pinch.panY) * ratio;
      g.moved = true;
      applyImageTransform(g);
      event.preventDefault?.();
      return;
    }
    if (g.zoom <= 1 || !g.last) return;
    const dx = event.clientX - g.last.x;
    const dy = event.clientY - g.last.y;
    if (!dx && !dy) return;
    if (Math.hypot(dx, dy) > 2) g.moved = true;
    g.last = { x: event.clientX, y: event.clientY };
    g.panX += dx;
    g.panY += dy;
    applyImageTransform(g);
    event.preventDefault?.();
  });
  app.addEventListener('pointerup', endImagePointer);
  app.addEventListener('pointercancel', endImagePointer);

  let resizeState = null;
  app.addEventListener('pointerdown', event => {
    const handle = event.target.closest?.('.col-grip');
    if (!handle) return;
    const table = handle.closest?.('.file-table-head');
    const tracks = table ? getComputedStyle(table).gridTemplateColumns.split(/\s+/).filter(Boolean).map(Number.parseFloat) : [];
    const base = { name: 140, date: 140, type: 78, size: 88 };
    if (tracks.length === 4 && tracks.every(Number.isFinite)) {
      state.columnOrder.forEach((key, index) => { base[key] = tracks[index]; });
    }
    resizeState = { key: handle.dataset.resizeColumn, x: event.clientX, table, base, dragging: false };
    handle.setPointerCapture?.(event.pointerId);
    event.preventDefault?.();
  });
  app.addEventListener('pointermove', event => {
    if (!resizeState) return;
    const delta = event.clientX - resizeState.x;
    if (!resizeState.dragging && Math.abs(delta) < 2) return;
    resizeState.dragging = true;
    event.preventDefault?.();
    const key = resizeState.key;
    const widths = { ...resizeState.base };
    const min = key === 'name' ? 110 : 50;
    widths[key] = Math.max(min, widths[key] + delta);
    state.columnWidths = {
      name: `${widths.name}px`, date: `${widths.date}px`,
      type: `${widths.type}px`, size: `${widths.size}px`
    };
    app.style.setProperty('--file-columns', activeColumns());
    app.style.setProperty('--file-table-width', tableWidthValue(state.columnWidths));
  });
  app.addEventListener('pointerup', () => {
    if (!resizeState) return;
    const dragging = resizeState.dragging;
    resizeState = null;
    if (!dragging) return;
    void savePrefs({ columnWidths: state.columnWidths });
  });
  function clearLongPress() {
    if (longPressTimer !== null) {
      window.clearTimeout(longPressTimer);
      longPressTimer = null;
    }
    longPressOrigin = null;
  }
  app.addEventListener('pointercancel', () => { resizeState = null; clearLongPress(); });
  app.addEventListener('pointerdown', event => {
    if ((state.view !== 'browse' && state.view !== 'trash') || state.sheet || state.dialog || state.detailOpen) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const row = event.target.closest?.('.file-row');
    if (!row || event.target.closest?.('.more-button')) return;
    const pathname = row.dataset.path;
    const trashId = row.dataset.trashId;
    if (state.view === 'browse' && !pathname) return;
    if (state.view === 'trash' && !trashId) return;
    clearLongPress();
    longPressOrigin = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    longPressTimer = window.setTimeout(() => {
      longPressTimer = null;
      longPressOrigin = null;
      if ((state.view !== 'browse' && state.view !== 'trash') || state.sheet || state.dialog || state.detailOpen) return;
      suppressClickUntil = Date.now() + 800;
      if (state.view === 'trash') openTrashMenu(trashId);
      else openEntryMenu(pathname);
    }, 520);
  });
  app.addEventListener('pointermove', event => {
    if (longPressTimer === null || !longPressOrigin) return;
    if (longPressOrigin.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - longPressOrigin.x, event.clientY - longPressOrigin.y) > 8) clearLongPress();
  });
  app.addEventListener('pointerup', clearLongPress);
  app.addEventListener('pointerleave', clearLongPress);
  app.addEventListener('contextmenu', event => {
    if ((state.view !== 'browse' && state.view !== 'trash') || state.sheet || state.dialog || state.detailOpen) return;
    const row = event.target.closest?.('.file-row');
    const pathname = row?.dataset.path;
    const trashId = row?.dataset.trashId;
    if (state.view === 'browse' && !pathname) return;
    if (state.view === 'trash' && !trashId) return;
    event.preventDefault?.();
    clearLongPress();
    suppressClickUntil = Date.now() + 800;
    if (state.view === 'trash') openTrashMenu(trashId);
    else openEntryMenu(pathname);
  });
  app.addEventListener('scroll', event => {
    if (state.view !== 'chat') return;
    const box = event.target;
    if (!box?.classList?.contains?.('chat-body')) return;
    syncChatScrollState(box);
  }, true);
  app.addEventListener('focusin', event => {
    if (event.target?.id === 'chat-input') app.classList.add('chat-input-focus');
  });
  app.addEventListener('focusout', event => {
    if (event.target?.id === 'chat-input') app.classList.remove('chat-input-focus');
  });
  if (window.visualViewport) {
    const syncChatViewport = () => {
      if (state.view === 'chat') app.style.setProperty('--chat-vh', `${Math.round(window.visualViewport.height)}px`);
    };
    window.visualViewport.addEventListener('resize', syncChatViewport);
    window.visualViewport.addEventListener('scroll', syncChatViewport);
  }

  app.addEventListener('change', event => {
    if (event.target.id === 'ai-provider') {
      state.ai.providerId = event.target.value;
      state.ai.model = '';
      state.ai.models = [];
      state.ai.ready = false;
      void savePrefs({ aiProviderId: state.ai.providerId, aiModel: '' });
      void loadAiSettings();
      return;
    }
    if (event.target.id === 'ai-model') {
      state.ai.model = event.target.value;
      void savePrefs({ aiProviderId: state.ai.providerId, aiModel: state.ai.model });
      return;
    }
    if (event.target.id !== 'category-extension' || state.browse.mode !== 'category') return;
    state.browse.extension = event.target.value;
    state.browse.offset = 0;
    void loadBrowse({ silent: true });
  });

  app.addEventListener('input', event => {
    if (event.target.id === 'chat-input') {
      state.chat.draft = event.target.value;
      scheduleChatPersist();
      return;
    }
    if (event.target.id === 'browse-search-input') {
      const query = event.target.value;
      ++browseSeq;
      clearSearchTimer();
      if (state.view !== 'browse') { state.view = 'browse'; state.browse.searchOpen = true; }
      if (state.browse.mode !== 'search') {
        setBrowseState('search', { query });
      } else {
        state.browse.query = query;
        state.browse.offset = 0;
      }
      if (!query.trim()) {
        state.browse.loading = false;
        state.browse.items = [];
        state.browse.total = 0;
        state.browse.more = false;
        state.browse.error = '';
        updateBrowseResults();
        return;
      }
      if (!state.browse.items.length) {
        state.browse.loading = true;
        updateBrowseResults();
      }
      searchTimer = window.setTimeout(() => { searchTimer = null; void loadBrowse({ silent: true }); }, 220);
      return;
    }
    if (event.target.id === 'dialog-input' && state.dialog) {
      state.dialog.value = event.target.value;
      updateDialogConfirm();
    }
  });

  app.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (back()) event.preventDefault();
      return;
    }
    if (event.key === 'Enter') {
      if (event.target.id === 'browse-search-input') {
        clearSearchTimer();
        if (state.browse.query.trim()) {
          void loadBrowse({ silent: true });
        }
        return;
      }
      if (event.target.id === 'dialog-input') { void confirmDialog(); return; }
    }
    if ((event.key === ' ' || event.key === 'Enter') && event.target.dataset?.action === 'open-entry' && event.target.tagName !== 'BUTTON') {
      event.preventDefault();
      void handleOpenEntry(event.target.dataset.path);
    }
  });

  function installEdgeSwipeGuard() {
    if (typeof document.addEventListener !== 'function') return;
    let gesture = null;
    const isHorizontalAllowed = (target) => {
      let node = target && target.nodeType === 1 ? target : target?.parentElement;
      while (node && node !== document.body) {
        const classes = node.classList;
        if (classes?.contains('image-pan') || classes?.contains('image-fullscreen-stage') || classes?.contains('image-zoom')) return true;
        if (classes?.contains('file-table-scroll')) {
          return (node.scrollWidth || 0) > (node.clientWidth || 0) && (node.scrollLeft || 0) > 0;
        }
        node = node.parentElement;
      }
      return false;
    };
    const onStart = (event) => {
      if (event.touches?.length !== 1) { gesture = null; return; }
      const touch = event.touches[0];
      gesture = {
        x: touch.clientX, y: touch.clientY, blocked: false,
        horizontalAllowed: isHorizontalAllowed(event.target)
      };
    };
    const onMove = (event) => {
      if (!gesture || event.touches?.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - gesture.x;
      const dy = touch.clientY - gesture.y;
      if (!gesture.blocked) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { gesture = null; return; }
        if (Math.abs(dx) > 8 && Math.abs(dx) >= Math.abs(dy) * 1.05) {
          const rightSwipe = dx > 0;
          if (rightSwipe && !gesture.horizontalAllowed) gesture.blocked = true;
          else { gesture = null; return; }
        }
        if (!gesture.blocked) return;
      }
      if (event.cancelable) event.preventDefault();
      event.stopPropagation?.();
    };
    const onEnd = () => { gesture = null; };
    document.addEventListener('touchstart', onStart, { passive: true, capture: true });
    document.addEventListener('touchmove', onMove, { passive: false, capture: true });
    document.addEventListener('touchend', onEnd, { passive: true, capture: true });
    document.addEventListener('touchcancel', onEnd, { passive: true, capture: true });
  }

  async function boot() {
    installEdgeSwipeGuard();
    window.addEventListener?.('error', event => {
      if (event?.message) showError(new Error(`页面脚本错误：${event.message}`));
    });
    window.addEventListener?.('unhandledrejection', event => {
      const reason = event?.reason;
      showError(reason instanceof Error ? reason : new Error(`页面异步错误：${reason}`));
    });
    const { themeVersion, columnWidthsVersion, guideSeen, guideVersion, ...legacy } = readCachedPrefs();
    if (themeVersion !== 2) delete legacy.theme;
    if (columnWidthsVersion !== 3) delete legacy.columnWidths;
    let hostGuide = null;
    let prefsUnavailable = false;
    const [hostPrefs, guide, chatHistory] = await Promise.allSettled([
      withTimeout(invoke('ui.prefs.get', { legacy }), 5000, '读取插件设置超时。'),
      withTimeout(invoke('ui.guide.get'), 5000, '读取新手引导状态超时。'),
      withTimeout(invoke('ui.chat.load'), 5000, '读取 AI 对话记录超时。')
    ]);
    if (hostPrefs.status === 'fulfilled') pagePrefs = hostPrefs.value;
    else {
      pagePrefs = legacy;
      prefsUnavailable = true;
    }
    applyPrefs(pagePrefs);
    if (guide.status === 'fulfilled') hostGuide = guide.value;
    state.guide.seen = guideVersion === GUIDE_VERSION && guideSeen === true;
    if (hostGuide && hostGuide.seen === true && Number(hostGuide.version) >= GUIDE_VERSION) {
      state.guide.seen = true;
    } else if (state.guide.seen) {
      void invoke('ui.guide.set', { seen: true, version: GUIDE_VERSION }).catch(() => undefined);
    } else {
      state.guide.seen = false;
    }
    if (!state.guide.seen) {
      state.guide.open = true;
      state.guide.step = 0;
      state.guide.initial = true;
    }
    if (!prefsUnavailable) cachePrefs(pagePrefs);
    loadChatSessions(chatHistory.status === 'fulfilled' ? chatHistory.value : null, chatHistory.status === 'fulfilled');
    render();
    if (prefsUnavailable) notify('暂时无法读取已保存的设置，当前使用页面缓存或默认值。');
    await Promise.all([loadNotes({ silent: true }), loadLocations()]);
    if (window.aicode?.ui?.onBack) {
      try { await window.aicode.ui.onBack(back); } catch { /* 页面内保留返回按钮 */ }
    }
    try {
      const current = await invoke('ui.scan.current');
      state.statusLoaded = true;
      if (current && current.state !== 'failed') {
        applyStatus(current);
        if (!state.browse.dirPath) state.browse.dirPath = defaultBrowseRoot();
        if (!withinPath(state.analysis.path, current.rootPath)) state.analysis.path = current.rootPath;
        if (current.state === 'running') schedulePoll(0);
        await loadHome({ force: true });
      } else {
        state.status = null;
        state.starting = false;
        state.home.loaded = false;
      }
      render();
      if (isRunning()) schedulePoll(0);
    } catch (error) {
      state.statusLoaded = true;
      state.home.loaded = true;
      render();
      showError(error);
    }
  }

  void boot();
})();
