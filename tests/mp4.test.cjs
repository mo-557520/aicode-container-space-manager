const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const { runInNewContext } = require('node:vm');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { createFile } = require('mp4box');

const MIB = 1024 * 1024;
const CHUNK = 512 * 1024;
const script = readFileSync(require.resolve('../src/pages/mp4.js'), 'utf8');
const library = new URL('./mp4box.all.mjs', pathToFileURL(require.resolve('mp4box')));

function boxHeader(type, size) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(size);
  header.write(type, 4, 'ascii');
  return header;
}

function sparseFile(parts) {
  const size = parts.reduce((end, part) => Math.max(end, part.offset + part.bytes.length), 0);
  return {
    size,
    async read(offset, length) {
      assert.ok(offset >= 0 && length > 0 && length <= CHUNK && offset + length <= size);
      const output = Buffer.alloc(length + 9);
      for (const part of parts) {
        const start = Math.max(offset, part.offset);
        const end = Math.min(offset + length, part.offset + part.bytes.length);
        if (start < end) output.set(part.bytes.subarray(start - part.offset, end - part.offset), 4 + start - offset);
      }
      return output.subarray(4, 4 + length);
    }
  };
}

function regularMp4({ tail = false, audio = false, duration = 40 } = {}) {
  const file = createFile();
  const videoId = file.addTrack({ timescale: 1000, duration: duration * 1000, media_duration: duration * 1000, brands: ['isom', 'iso6'] });
  if (audio) file.addTrack({ type: 'mp4a', hdlr: 'soun', timescale: 1000, duration: duration * 1000, media_duration: duration * 1000 });
  file.moov.boxes.splice(file.moov.boxes.indexOf(file.moov.mvex), 1);
  delete file.moov.mvex;
  const sampleSize = 256 * 1024;
  const count = 4 * duration;
  const mdatLength = 8 + count * sampleSize;
  const marker = Buffer.from([0x31, 0x24, 0x72, 0x98]);
  for (const track of file.moov.traks) {
    const table = track.mdia.minf.stbl;
    const video = track.tkhd.track_id === videoId;
    table.stts.sample_counts = [count];
    table.stts.sample_deltas = [250];
    table.stsc.first_chunk = [1];
    table.stsc.samples_per_chunk = [1];
    table.stsc.sample_description_index = [1];
    table.stsz.sample_size = video ? sampleSize - (audio ? marker.length : 0) : marker.length;
    table.stsz.sample_sizes = Array(count).fill(table.stsz.sample_size);
    table.stco.chunk_offsets = Array(count).fill(0);
  }
  const initial = Buffer.from(file.getBuffer().buffer);
  const ftyp = initial.subarray(0, initial.readUInt32BE());
  const moovLength = initial.length - ftyp.length;
  const mdatOffset = ftyp.length + (tail ? 0 : moovLength);
  for (const track of file.moov.traks) {
    const table = track.mdia.minf.stbl;
    const video = track.tkhd.track_id === videoId;
    table.stco.chunk_offsets = Array.from({ length: count }, (_, i) => mdatOffset + 8 + i * sampleSize + (video ? 0 : sampleSize - marker.length));
  }
  const moov = Buffer.from(file.getBuffer().buffer).subarray(ftyp.length);
  const moovOffset = tail ? mdatOffset + mdatLength : ftyp.length;
  return {
    ...sparseFile([
      { offset: 0, bytes: ftyp },
      { offset: mdatOffset, bytes: boxHeader('mdat', mdatLength) },
      { offset: mdatOffset + 8, bytes: marker },
      { offset: mdatOffset + mdatLength - marker.length, bytes: marker },
      { offset: moovOffset, bytes: moov }
    ]),
    moovOffset,
    mdatOffset,
    moov,
    marker
  };
}

function fragmentedMp4() {
  const file = createFile();
  const id = file.addTrack({ timescale: 1000 });
  for (let i = 0; i < 12; i += 1) {
    file.addSample(id, Uint8Array.of(1, 2, 3), { dts: i * 1000, cts: i * 1000, duration: 1000, is_sync: i % 3 === 0 });
  }
  const bytes = Buffer.from(file.getBuffer().buffer);
  const ftypLength = bytes.readUInt32BE();
  const moovEnd = ftypLength + bytes.readUInt32BE(ftypLength);
  const pad = 9 * MIB;
  return sparseFile([
    { offset: 0, bytes: bytes.subarray(0, moovEnd) },
    { offset: moovEnd, bytes: boxHeader('free', pad) },
    { offset: moovEnd + pad, bytes: bytes.subarray(moovEnd) }
  ]);
}

function ranges(entries) {
  return { length: entries.length, start: (index) => entries[index][0], end: (index) => entries[index][1] };
}

function simulatedPage({ mse = true, autoUpdate = true, supports = () => true } = {}) {
  const sources = [];
  const revoked = [];
  const errors = [];
  class Video extends EventTarget {
    src = '';
    currentTime = 0;
    readyState = 0;
    seeking = false;
    loads = 0;
    get buffered() {
      let entries = sources[0]?.sourceBuffers[0]?.entries || [];
      for (const buffer of sources[0]?.sourceBuffers.slice(1) || []) {
        entries = entries.flatMap(([a, b]) => buffer.entries.map(([c, d]) => [Math.max(a, c), Math.min(b, d)]).filter(([start, end]) => end > start));
      }
      return ranges(entries);
    }
    setTime(time, seek = false) {
      this.currentTime = time;
      this.seeking = seek;
      this.dispatchEvent(new Event(seek ? 'seeking' : 'timeupdate'));
    }
    removeAttribute(name) { assert.equal(name, 'src'); this.src = ''; }
    load() { this.loads += 1; }
  }
  const video = new Video();
  class SourceBuffer extends EventTarget {
    updating = false;
    timestampOffset = 0;
    entries = [];
    appends = 0;
    removals = 0;
    firstPayload;
    constructor(source, mime) { super(); this.source = source; this.mime = mime; }
    get buffered() { return ranges(this.entries); }
    update(action) {
      assert.equal(this.updating, false);
      if (this.source.readyState === 'ended') this.source.readyState = 'open';
      assert.equal(this.source.readyState, 'open');
      this.updating = true;
      if (autoUpdate) queueMicrotask(() => {
        if (!this.updating) return;
        action();
        this.updating = false;
        this.dispatchEvent(new Event('updateend'));
      });
    }
    appendBuffer(data) {
      this.appends += 1;
      const bytes = Buffer.from(data);
      this.update(() => {
        const parser = createFile();
        const part = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        part.fileStart = 0;
        parser.appendBuffer(part);
        const traf = parser.moofs[0]?.trafs[0];
        if (!traf) { assert.ok(parser.moov); return; }
        const trun = traf.truns[0];
        this.firstPayload ??= bytes.subarray(trun.data_offset, trun.data_offset + 4);
        const start = traf.tfdt.baseMediaDecodeTime / 1000 + this.timestampOffset;
        const end = start + trun.sample_duration.reduce((sum, value) => sum + value, 0) / 1000;
        const last = this.entries[this.entries.length - 1];
        if (last && last[1] === start) last[1] = end;
        else this.entries.push([start, end]);
        if (video.readyState < 2 && this.mime.startsWith('video')) {
          video.readyState = 2;
          queueMicrotask(() => video.dispatchEvent(new Event('loadeddata')));
        }
      });
    }
    remove(start, end) {
      this.removals += 1;
      this.update(() => { this.entries = this.entries.map(([a, b]) => [Math.max(a, end), b]).filter(([a, b]) => a < b); });
    }
    abort() { this.updating = false; this.dispatchEvent(new Event('abort')); }
  }
  class MediaSource extends EventTarget {
    readyState = 'closed';
    sourceBuffers = [];
    ends = 0;
    static isTypeSupported(mime) { return supports(mime); }
    addSourceBuffer(mime) {
      const buffer = new SourceBuffer(this, mime);
      this.sourceBuffers.push(buffer);
      return buffer;
    }
    removeSourceBuffer(buffer) { this.sourceBuffers.splice(this.sourceBuffers.indexOf(buffer), 1); }
    endOfStream() { this.readyState = 'ended'; this.ends += 1; }
  }
  const window = { MediaSource: mse ? MediaSource : undefined };
  // Node 20 的 vm 动态导入需要实验标志；测试只替换加载入口，仍使用已安装的真实 ESM 库。
  assert.ok(script.includes("import('./mp4box/mp4box.all.js')"));
  runInNewContext(script.replace("import('./mp4box/mp4box.all.js')", '__importMp4box()'), {
    window, Uint8Array, DataView, Error, setTimeout, clearTimeout,
    __importMp4box: () => import(library),
    URL: {
      createObjectURL(source) {
        sources.push(source);
        queueMicrotask(() => { source.readyState = 'open'; source.dispatchEvent(new Event('sourceopen')); });
        return `blob:mp4-${sources.length}`;
      },
      revokeObjectURL(url) { revoked.push(url); }
    }
  });
  return { video, sources, revoked, errors, open: window.CsmMp4.open };
}

async function until(predicate) {
  for (let tries = 0; tries < 100; tries += 1) {
    if (predicate()) return;
    await delay(5);
  }
  assert.fail('未等到预期的 MSE 状态');
}

function withSampleCount(file, count) {
  const countOffset = file.moovOffset + file.moov.indexOf('stsz') + 12;
  return {
    ...file,
    async read(offset, length) {
      const result = await file.read(offset, length);
      if (countOffset >= offset && countOffset + 4 <= offset + length) {
        new DataView(result.buffer, result.byteOffset, result.byteLength).setUint32(countOffset - offset, count);
      }
      return result;
    }
  };
}

function start(t, page, file, thumbnail = false) {
  const reads = [];
  let inFlight = 0;
  const close = page.open({
    video: page.video, size: file.size, thumbnail,
    async read(offset, length) {
      assert.equal(inFlight, 0);
      reads.push({ offset, length });
      inFlight += 1;
      try { return await file.read(offset, length); } finally { inFlight -= 1; }
    },
    onError: (error) => page.errors.push(error)
  });
  assert.equal(typeof close, 'function');
  t.after(close);
  return { reads, close };
}

test('tail moov: large thumbnail reads only the start of the video track and signals loadeddata', async (t) => {
  const file = regularMp4({ tail: true, audio: true, duration: 64 });
  const page = simulatedPage();
  let loaded = false;
  page.video.addEventListener('loadeddata', () => { loaded = true; });
  const { reads, close } = start(t, page, file, true);
  await until(() => page.sources[0]?.ends || page.errors.length);
  assert.deepEqual(page.errors, []);
  assert.ok(loaded);
  assert.equal(page.sources[0].sourceBuffers.length, 1);
  assert.deepEqual(page.sources[0].sourceBuffers[0].firstPayload, file.marker);
  assert.ok(reads.some(({ offset }) => offset === file.moovOffset));
  assert.ok(reads.every(({ offset }) => offset < file.mdatOffset + 2 * MIB || offset >= file.moovOffset));
  // 2 秒视频样本本身约 2 MiB，加元数据后仍应远小于整部 4 GiB 级文件。
  assert.ok(reads.reduce((sum, entry) => sum + entry.length, 0) < 4 * MIB);
  close();
  close();
  assert.deepEqual(page.revoked, ['blob:mp4-1']);
  assert.equal(page.video.src, '');
});

test('playback prebuffers only a short window, resumes on demand and supports forward and backward seeks', async (t) => {
  const file = regularMp4({ audio: true, duration: 64 });
  const page = simulatedPage();
  const { reads } = start(t, page, file);
  const end = () => page.video.buffered.length ? page.video.buffered.end(0) : 0;
  await until(() => end() >= 8 || page.errors.length);
  assert.deepEqual(page.errors, []);
  assert.equal(page.sources[0].sourceBuffers.length, 2);
  assert.ok(end() <= 9);
  const pausedReads = reads.length;
  await delay(20);
  assert.equal(reads.length, pausedReads);
  page.video.setTime(5);
  await until(() => end() >= 13 || page.errors.length);
  const beforeSeek = reads.length;
  page.video.setTime(42, true);
  await until(() => end() >= 50 || page.errors.length);
  assert.deepEqual(page.errors, []);
  assert.ok(reads[beforeSeek].offset >= file.mdatOffset + 41 * MIB);
  assert.ok(page.sources[0].sourceBuffers.every((buffer) => buffer.removals > 0));
  page.video.setTime(2, true);
  await until(() => end() === 10 || page.errors.length);
  assert.deepEqual(page.errors, []);
  assert.equal(page.video.buffered.start(0), 2);
});

test('fragmented MP4 scans moof incrementally and skips a large free box', async (t) => {
  const file = fragmentedMp4();
  const page = simulatedPage();
  const { reads } = start(t, page, file, true);
  await until(() => page.sources[0]?.ends || page.errors.length);
  assert.deepEqual(page.errors, []);
  assert.equal(page.video.readyState, 2);
  assert.ok(reads.some(({ offset }) => offset > 9 * MIB));
  assert.ok(reads.reduce((sum, entry) => sum + entry.length, 0) < 4096);
});

test('cancellation during a read prevents further reads, callbacks and URL allocation', async (t) => {
  const page = simulatedPage();
  let finish;
  const { reads, close } = start(t, page, { size: 64 * MIB, read: () => new Promise((resolve) => { finish = resolve; }) });
  await until(() => finish);
  close();
  finish(Uint8Array.of(1));
  await delay(10);
  assert.equal(reads.length, 1);
  assert.deepEqual(page.sources, []);
  assert.deepEqual(page.errors, []);
});

test('cancellation clears an in-flight SourceBuffer update and revokes its URL', async (t) => {
  const page = simulatedPage({ autoUpdate: false });
  const { close } = start(t, page, regularMp4());
  await until(() => page.sources[0]?.sourceBuffers[0]?.updating || page.errors.length);
  assert.deepEqual(page.errors, []);
  const buffer = page.sources[0].sourceBuffers[0];
  close();
  assert.equal(buffer.updating, false);
  assert.equal(page.sources[0].sourceBuffers.length, 0);
  assert.equal(page.video.loads, 1);
  assert.deepEqual(page.revoked, ['blob:mp4-1']);
  assert.deepEqual(page.errors, []);
});

test('missing MSE fails once without a read; an unsupported codec never allocates a URL', async (t) => {
  const file = regularMp4();
  const unavailable = simulatedPage({ mse: false });
  const { reads } = start(t, unavailable, file);
  await until(() => unavailable.errors.length);
  assert.equal(reads.length, 0);
  assert.equal(unavailable.errors.length, 1);
  assert.ok(unavailable.errors[0] instanceof Error);
  assert.match(unavailable.errors[0].message, /MSE/);
  const unsupported = simulatedPage({ supports: () => false });
  start(t, unsupported, file);
  await until(() => unsupported.errors.length);
  assert.match(unsupported.errors[0].message, /编码/);
  assert.deepEqual(unsupported.sources, []);
});

test('metadata sample tables beyond the indexing cap fail without allocating a media URL', async (t) => {
  const page = simulatedPage();
  const { reads } = start(t, page, withSampleCount(regularMp4(), 200000));
  await until(() => page.errors.length);
  assert.equal(page.errors.length, 1);
  assert.match(page.errors[0].message, /样本数/);
  assert.deepEqual(page.sources, []);
  assert.ok(reads.every(({ length }) => length <= CHUNK));
});
