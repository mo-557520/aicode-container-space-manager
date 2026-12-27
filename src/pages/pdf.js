(() => {
  'use strict';

  const base = new URL('./pdfjs/', document.currentScript.src).href;
  const blockSize = 256 * 1024;

  function open({ root, size, read, onError, pageNumber = 1, onPage }) {
    const canvas = root.querySelector('canvas');
    const label = root.querySelector('[data-pdf-status]');
    const buttons = [...root.querySelectorAll('[data-pdf]')];
    let closed = false;
    let loading;
    let pdf;
    let rendering;
    let zoom = 1;
    let page = pageNumber;
    let timer;
    let busy = false;

    function close() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      root.removeEventListener('click', click);
      rendering?.cancel();
      if (loading) void loading.destroy().catch(() => {});
      canvas.width = canvas.height = 0;
    }

    function fail(error) {
      if (closed) return;
      close();
      onError(error);
    }

    function waitForPage() {
      clearTimeout(timer);
      timer = setTimeout(() => fail(new Error('PDF 加载超时')), 35000);
    }

    async function draw() {
      if (closed || busy || !pdf) return;
      busy = true;
      waitForPage();
      buttons.forEach(button => { button.disabled = true; });
      label.textContent = `正在绘制第 ${page} 页…`;
      try {
        const current = await pdf.getPage(page);
        if (closed) return;
        const { width, height } = current.getViewport({ scale: 1 });
        if (!(width > 0 && height > 0)) throw new Error('页面尺寸无效');
        const cssWidth = Math.max(1, canvas.parentElement.clientWidth) * zoom;
        const scale = Math.min(cssWidth * Math.min(window.devicePixelRatio || 1, 2) / width,
          4096 / Math.max(width, height), Math.sqrt(5000000 / (width * height)));
        const viewport = current.getViewport({ scale });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        canvas.style.width = `${zoom * 100}%`;
        rendering = current.render({ canvas, viewport, annotationMode: 0 });
        await rendering.promise;
        if (closed) return;
        rendering = null;
        current.cleanup();
        canvas.parentElement.scrollTo(0, 0);
        label.textContent = `${page} / ${pdf.numPages} · ${Math.round(zoom * 100)}%`;
        onPage(page);
        clearTimeout(timer);
        for (const button of buttons) {
          button.disabled = { prev: page <= 1, next: page >= pdf.numPages, in: zoom >= 3, out: zoom <= 1 }[button.dataset.pdf];
        }
      } catch (error) { fail(error); }
      finally { busy = false; }
    }

    function click(event) {
      const action = event.target.closest('[data-pdf]')?.dataset.pdf;
      if (!action || closed || busy || !pdf) return;
      if (action === 'next' && page < pdf.numPages) page++;
      if (action === 'prev' && page > 1) page--;
      if (action === 'in') zoom = Math.min(3, zoom + 0.5);
      if (action === 'out') zoom = Math.max(1, zoom - 0.5);
      void draw();
    }

    async function start() {
      if (!size || size > 96 * 1024 * 1024) throw new Error('PDF 为空或超过 96 MiB');
      waitForPage();
      const lib = await import('./pdfjs/pdf.min.js');
      if (closed) return;
      lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
      const initial = await read(0, Math.min(size, blockSize));
      if (closed) return;
      const source = { data: initial };
      if (initial.length < size) {
        // PDF.js 有时合并相邻区间；每次桥接读取仍限制为 256 KiB。
        const range = new lib.PDFDataRangeTransport(size, initial, true);
        range.requestDataRange = async (begin, end) => {
          try {
            if (closed) return;
            const bytes = new Uint8Array(end - begin);
            for (let off = begin; off < end; off += blockSize) {
              const part = await read(off, Math.min(end - off, blockSize));
              if (closed) return;
              bytes.set(part, off - begin);
              waitForPage();
            }
            range.onDataRange(begin, bytes);
          } catch (error) { fail(error); }
        };
        delete source.data;
        Object.assign(source, { range, length: size, rangeChunkSize: blockSize, disableStream: true, disableAutoFetch: true });
      }
      loading = lib.getDocument({ ...source, isEvalSupported: false, enableXfa: false, useWorkerFetch: false,
        cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/',
        wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/', maxImageSize: 24000000, canvasMaxAreaInBytes: 24000000 });
      loading.onPassword = () => fail(new Error('暂不支持加密 PDF'));
      pdf = await loading.promise;
      if (closed) return;
      page = Math.max(1, Math.min(page, pdf.numPages));
      root.addEventListener('click', click);
      await draw();
    }

    void start().catch(fail);
    return close;
  }

  window.CsmPdf = { open };
})();
