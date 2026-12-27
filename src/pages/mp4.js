(() => {
  'use strict';

  const MIB = 1024 * 1024;
  const CHUNK = 512 * 1024;
  const MAX_BOX = 8 * MIB;
  const MAX_SAMPLES = 120000;
  const MAX_SAMPLE_BYTES = 8 * MIB;
  const SEGMENT_BYTES = 2 * MIB;
  const THUMB_BYTES = 8 * MIB;
  const THUMB_SECONDS = 2;
  const AHEAD = 8;
  const BEHIND = 12;
  const TIMEOUT = 15000;
  const CLOSED = Symbol();
  const SEEKING = Symbol();

  function boxHeader(view, start, limit) {
    const type = String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + start + 4, 4));
    let length = view.getUint32(start);
    const extended = length === 1;
    const header = (extended ? 16 : 8) + (type === 'uuid' ? 16 : 0);
    if (extended) length = view.getUint32(start + 8) * 0x100000000 + view.getUint32(start + 12);
    if (!extended && length === 0) length = limit - start;
    if (!Number.isSafeInteger(length) || length < header || length > limit - start) {
      throw new Error('MP4 box 长度无效');
    }
    return { type, length, header, extended };
  }

  function countSamples(view, start, end, remaining) {
    for (let pos = start; pos < end;) {
      if (end - pos < 8) throw new Error('MP4 元数据不完整');
      const { type, length, header } = boxHeader(view, pos, end);
      const body = pos + header;
      const next = pos + length;
      if (['trak', 'mdia', 'minf', 'stbl', 'traf'].includes(type)) {
        remaining = countSamples(view, body, next, remaining);
      } else if (type === 'stsz' || type === 'stz2' || type === 'trun') {
        const offset = body + (type === 'trun' ? 4 : 8);
        if (offset + 4 > next) throw new Error('MP4 样本表不完整');
        remaining -= view.getUint32(offset);
        if (remaining < 0) throw new Error('MP4 样本数超过预览上限');
      }
      pos = next;
    }
    return remaining;
  }

  // B 帧使 cts 在文件顺序上非单调，排序与分段一律用解码时间；MSE 的时间轴也来自 dts。
  function sampleTime(track, sample, clock = 'dts') {
    const value = sample[clock] ?? sample.dts ?? 0;
    return value / track.timescale + track.shift;
  }

  function sampleAt(track, time, sync) {
    const samples = track.samples;
    let low = 0;
    let high = samples.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (sampleTime(track, samples[mid]) <= time) low = mid + 1;
      else high = mid;
    }
    let index = Math.max(0, low - 1);
    if (sync) {
      while (index > 0 && !samples[index].is_sync) index -= 1;
      if (!samples[index]?.is_sync) {
        const first = samples.findIndex((sample) => sample.is_sync);
        index = first === -1 ? samples.length : first;
      }
    }
    return index;
  }

  function trackShift(track, timescale) {
    let shift = 0;
    for (const edit of track.edits || []) {
      // 负偏移会让首帧时间戳小于 0，部分 WebView 直接拒绝；宁可保留编码器延迟也不出现负时间轴。
      if (edit.media_time >= 0) return Math.max(0, shift - edit.media_time / track.timescale);
      shift += edit.segment_duration / timescale;
    }
    return Math.max(0, shift);
  }

  function open({ video, size, read, thumbnail, onError }) {
    let closed = false;
    let source;
    let url;
    let pending;
    let wake;
    let seekTo = null;
    const listeners = [];
    const buffers = [];

    function listen(target, name, callback) {
      target.addEventListener(name, callback);
      listeners.push(() => target.removeEventListener(name, callback));
    }

    function close() {
      if (closed) return;
      closed = true;
      pending?.();
      wake?.();
      for (const unlisten of listeners.splice(0)) unlisten();
      for (const buffer of buffers.splice(0)) {
        if (source.readyState === 'open') {
          try { if (buffer.updating) buffer.abort(); } catch { /* MediaSource 可能已经分离 */ }
          try { source.removeSourceBuffer(buffer); } catch { /* MediaSource 可能已经分离 */ }
        }
      }
      if (url) {
        try {
          if (video.src === url) {
            video.removeAttribute('src');
            video.load();
          }
        } finally {
          URL.revokeObjectURL(url);
          url = undefined;
          source = undefined;
        }
      }
    }

    function fail(error) {
      if (closed) return;
      close();
      try {
        onError(error instanceof Error ? error : new Error(error?.message || String(error)));
      } catch { /* 调用方回调异常不应中断清理流程 */ }
    }

    function checkOpen() {
      if (closed) throw CLOSED;
    }

    function waitFor(target, event, message, action) {
      return new Promise((resolve, reject) => {
        const finish = (error) => {
          clearTimeout(timer);
          target.removeEventListener(event, done);
          pending = undefined;
          if (error) reject(error);
          else resolve();
        };
        const done = () => finish();
        const timer = setTimeout(() => finish(new Error(message)), TIMEOUT);
        pending = done;
        target.addEventListener(event, done);
        try { action?.(); } catch (error) { finish(error); }
      });
    }

    function bufferedAt(time) {
      const ranges = video.buffered;
      for (let i = 0; i < ranges.length; i += 1) {
        if (ranges.start(i) <= time && time <= ranges.end(i)) return true;
      }
      return false;
    }

    async function readRange(offset, length, interruptible = false) {
      if (!Number.isSafeInteger(offset) || offset < 0 || length < 0 || length > size - offset) {
        throw new Error('MP4 读取范围无效');
      }
      const result = new Uint8Array(length);
      for (let pos = 0; pos < length;) {
        checkOpen();
        if (interruptible && seekTo !== null && !bufferedAt(seekTo)) throw SEEKING;
        const wanted = Math.min(CHUNK, length - pos);
        const bytes = await read(offset + pos, wanted);
        checkOpen();
        if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > wanted) {
          throw new Error('MP4 文件读取不完整');
        }
        result.set(bytes, pos);
        pos += bytes.byteLength;
      }
      return result;
    }

    async function headerAt(offset) {
      const bytes = await readRange(offset, Math.min(16, size - offset));
      if (bytes.byteLength < 8) throw new Error('MP4 box 头不完整');
      return { ...boxHeader(new DataView(bytes.buffer), 0, size - offset), offset };
    }

    async function update(buffer, action) {
      checkOpen();
      await waitFor(buffer, 'updateend', '等待 MP4 缓冲区更新超时', action);
      checkOpen();
    }

    async function trim(before, slack = 0) {
      for (const buffer of buffers) {
        const ranges = buffer.buffered;
        if (ranges.length && ranges.start(0) + slack < before) {
          await update(buffer, () => buffer.remove(0, Math.min(before, ranges.end(ranges.length - 1))));
        }
      }
    }

    async function append(buffer, bytes, retryQuota = false) {
      try {
        await update(buffer, () => buffer.appendBuffer(bytes));
      } catch (error) {
        if (!retryQuota || error.name !== 'QuotaExceededError') throw error;
        await trim(video.currentTime - 2);
        await update(buffer, () => buffer.appendBuffer(bytes));
      }
    }

    async function run() {
      checkOpen();
      const MSE = window.MediaSource;
      if (!MSE || typeof MSE.isTypeSupported !== 'function' || typeof URL.createObjectURL !== 'function') {
        throw new Error('当前 WebView 不支持 MSE，无法预览大 MP4');
      }
      if (!Number.isSafeInteger(size) || size < 8) throw new Error('MP4 文件大小无效');
      const { BoxParser, MultiBufferStream, createFile } = await import('./mp4box/mp4box.all.js');
      checkOpen();
      const file = createFile();
      let remainingSamples = MAX_SAMPLES;

      async function parseBox(box) {
        if (box.length > MAX_BOX) throw new Error('MP4 元数据超过预览上限');
        const bytes = await readRange(box.offset, box.length);
        if (box.type !== 'ftyp') {
          remainingSamples = countSamples(new DataView(bytes.buffer), box.header, box.length, remainingSamples);
        }
        bytes.buffer.fileStart = box.offset;
        bytes.buffer.usedBytes = 0;
        const stream = new MultiBufferStream(bytes.buffer);
        stream.isofile = file;
        stream.seek(box.offset + box.header, true, false);
        const parsed = new BoxParser.box[box.type](box.length);
        parsed.start = box.offset;
        parsed.hdr_size = box.header;
        if (box.extended) parsed.original_size = 1;
        if (parsed.parse(stream) === -1 || stream.getPosition() > box.offset + box.length) {
          throw new Error(`MP4 ${box.type} 元数据无效`);
        }
        return parsed;
      }

      // 按顶层 box 长度跳过 mdat；尾部 moov 不需要先读取媒体数据。
      let scanOffset = 0;
      let firstMoof;
      for (let scanned = 0; scanOffset < size && scanned < 4096 && !file.moov; scanned += 1) {
        const box = await headerAt(scanOffset);
        scanOffset += box.length;
        if (box.type === 'ftyp' || box.type === 'moov') file.addBox(await parseBox(box));
        if (box.type === 'moof' && firstMoof === undefined) firstMoof = box.offset;
      }
      if (!file.ftyp || !file.moov) throw new Error('找不到 MP4 文件头或 moov 元数据');
      file.buildSampleLists();
      const info = file.getInfo();
      let indexedAll = !info.isFragmented;
      if (firstMoof !== undefined) scanOffset = firstMoof;

      async function indexFragment() {
        for (let scanned = 0; scanOffset < size; scanned += 1) {
          if (scanned === 4096) throw new Error('找不到后续 MP4 片段');
          const box = await headerAt(scanOffset);
          scanOffset += box.length;
          if (box.type !== 'moof') continue;
          file.addBox(await parseBox(box));
          file.updateSampleLists();
          file.boxes.pop();
          file.moofs.length = 0;
          file.lastMoofIndex = 0;
          return;
        }
        indexedAll = true;
      }

      function pickTrack(tracks, kind) {
        for (const track of tracks) {
          if (!track.nb_samples && !info.isFragmented) continue;
          const mime = `${kind}/mp4; codecs="${track.codec}"`;
          if (MSE.isTypeSupported(mime)) {
            return { ...track, mime, shift: trackShift(track, info.timescale), samples: file.getTrackSamplesInfo(track.id), next: 0 };
          }
        }
        throw new Error(tracks.length ? `当前 WebView 不支持 MP4 ${kind === 'video' ? '视频' : '音频'}编码：${tracks[0].codec}` : 'MP4 文件没有可用的视频轨');
      }

      const picture = pickTrack(info.videoTracks, 'video');
      const tracks = [picture];
      if (!thumbnail && info.audioTracks.some((track) => track.nb_samples || info.isFragmented)) {
        try { tracks.push(pickTrack(info.audioTracks, 'audio')); } catch { /* 音频编码不支持时退化为静音播放 */ }
      }
      while (!picture.samples.length && !indexedAll) await indexFragment();
      picture.next = sampleAt(picture, 0, true);
      if (!picture.samples.length) throw new Error('MP4 文件没有视频样本');
      if (picture.next === picture.samples.length && indexedAll) throw new Error('MP4 视频没有可解码的关键帧');

      async function fragment(track, end) {
        // createFragment 只接收完整样本；这里按原文件偏移供数，不让 MP4Box 保留 mdat。
        const start = track.next;
        try {
          for (let i = start; i < end;) {
            const offset = track.samples[i].offset;
            let stop = i + 1;
            let length = track.samples[i].size;
            while (stop < end && track.samples[stop].offset === offset + length) {
              length += track.samples[stop].size;
              stop += 1;
            }
            const bytes = await readRange(offset, length, !thumbnail);
            for (let pos = 0; i < stop; i += 1) {
              const sample = track.samples[i];
              sample.data = stop === i + 1 && pos === 0 ? bytes : bytes.slice(pos, pos + sample.size);
              sample.alreadyRead = sample.size;
              pos += sample.size;
            }
          }
          return file.createFragment(track.id, start, end - 1).buffer;
        } finally {
          for (let i = start; i < end; i += 1) {
            track.samples[i].data = undefined;
            track.samples[i].alreadyRead = 0;
          }
        }
      }

      function segmentEnd(track, byteBudget, stopAt = Infinity) {
        const start = track.next;
        const first = track.samples[start];
        const until = Math.min(sampleTime(track, first) + 1, stopAt);
        let total = 0;
        let end = start;
        for (; end < track.samples.length && end - start < 120; end += 1) {
          const sample = track.samples[end];
          if (end > start && (sampleTime(track, sample) >= until || total + sample.size > SEGMENT_BYTES)) break;
          if (!Number.isSafeInteger(sample.size) || sample.size <= 0 || sample.size > MAX_SAMPLE_BYTES) {
            if (end > start) break;
            throw new Error('MP4 样本大小无效或超过预览上限');
          }
          if (total + sample.size > byteBudget) break;
          total += sample.size;
        }
        return { end, total };
      }

      source = new MSE();
      listen(source, 'sourceclose', () => fail(new Error('MP4 媒体源已关闭')));
      listen(video, 'error', () => fail(new Error(video.error?.message || 'WebView 无法解码 MP4')));
      url = URL.createObjectURL(source);
      await waitFor(source, 'sourceopen', '打开 MP4 媒体源超时', () => { video.src = url; });
      checkOpen();
      for (const track of tracks) {
        const buffer = source.addSourceBuffer(track.mime);
        buffers.push(buffer);
        listen(buffer, 'error', () => fail(new Error('WebView 无法追加 MP4 片段')));
        buffer.timestampOffset = track.shift;
        track.buffer = buffer;
        file.setSegmentOptions(track.id, buffer, {});
      }
      file.onSegment = () => {};
      for (const init of file.initializeSegmentation('per-track')) await append(init.user, init.buffer);

      if (thumbnail) {
        while (picture.next === picture.samples.length && !indexedAll) {
          await indexFragment();
          picture.next = sampleAt(picture, 0, true);
        }
        if (picture.next === picture.samples.length) throw new Error('MP4 视频没有可解码的关键帧');
        const stopAt = sampleTime(picture, picture.samples[picture.next]) + THUMB_SECONDS;
        let budget = THUMB_BYTES;
        while (budget > 0) {
          if (picture.next === picture.samples.length && !indexedAll) {
            await indexFragment();
            continue;
          }
          const sample = picture.samples[picture.next];
          if (!sample || sampleTime(picture, sample) >= stopAt) break;
          const { end, total } = segmentEnd(picture, budget, stopAt);
          if (end === picture.next) break;
          await append(picture.buffer, await fragment(picture, end));
          picture.next = end;
          budget -= total;
          const ranges = picture.buffer.buffered;
          if (ranges.length && video.currentTime < ranges.start(0)) video.currentTime = ranges.start(0);
        }
        source.endOfStream();
        if (video.readyState < 2) await waitFor(video, 'loadeddata', '等待 MP4 缩略图首帧超时');
        return;
      }

      const duration = info.duration / info.timescale || info.fragment_duration?.num / info.fragment_duration?.den;
      if (Number.isFinite(duration) && duration > 0) source.duration = duration;
      for (const name of ['timeupdate', 'waiting', 'play']) listen(video, name, () => wake?.());
      listen(video, 'seeking', () => { seekTo = video.currentTime; wake?.(); });
      if (video.seeking) seekTo = video.currentTime;

      function indexedThrough() {
        const last = picture.samples[picture.samples.length - 1];
        return last ? sampleTime(picture, last) + last.duration / picture.timescale : -Infinity;
      }

      for (;;) {
        checkOpen();
        if (seekTo !== null) {
          const target = seekTo;
          seekTo = null;
          if (!bufferedAt(target)) {
            while (!indexedAll && indexedThrough() < target && seekTo === null) await indexFragment();
            if (seekTo !== null) continue;
            await trim(Infinity);
            if (seekTo !== null) continue;
            picture.next = sampleAt(picture, target, true);
            const keyframe = picture.samples[picture.next];
            if (!keyframe) throw new Error('找不到 MP4 跳转位置的关键帧');
            for (const track of tracks.slice(1)) track.next = sampleAt(track, sampleTime(picture, keyframe), false);
          }
        }

        const now = video.currentTime;
        const horizon = now + AHEAD;
        if (now > BEHIND && bufferedAt(now)) await trim(now - BEHIND, 2);
        if (seekTo !== null) continue;
        let next;
        let time = Infinity;
        for (const track of tracks) {
          const sample = track.samples[track.next];
          if (sample && sampleTime(track, sample) < time) {
            next = track;
            time = sampleTime(track, sample);
          }
        }
        if (!indexedAll && tracks.some((track) => track.next === track.samples.length && indexedThrough() < horizon)) {
          await indexFragment();
          continue;
        }
        if (next && time < horizon) {
          const { end } = segmentEnd(next, MAX_SAMPLE_BYTES);
          try {
            const bytes = await fragment(next, end);
            if (seekTo !== null && !bufferedAt(seekTo)) continue;
            await append(next.buffer, bytes, true);
          } catch (error) {
            if (error === SEEKING) continue;
            throw error;
          }
          next.next = end;
        } else {
          await new Promise((resolve) => { wake = resolve; });
          wake = undefined;
        }
      }
    }

    void Promise.resolve().then(run).catch(fail);
    return close;
  }

  window.CsmMp4 = { open };
})();
