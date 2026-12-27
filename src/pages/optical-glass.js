(() => {
  'use strict';

  if (customElements.get('csm-optical-stage')) return;

  const THEMES = {
    rose: { name: 'Rose', label: '玫瑰', rgb: [1, 0.305, 0.684], accent: '#ff76b9', light: '#ffd8eb', deep: '#180818' },
    iris: { name: 'Iris', label: '鸢尾', rgb: [0.58, 0.376, 1], accent: '#ae8aff', light: '#e3dcff', deep: '#0d0a20' },
    ice: { name: 'Ice', label: '冰川', rgb: [0.174, 0.786, 0.94], accent: '#66ddf5', light: '#ddfbff', deep: '#061522' },
    amber: { name: 'Amber', label: '琥珀', rgb: [1, 0.526, 0.17], accent: '#ffa964', light: '#fff0d1', deep: '#1c0d08' }
  };
  const THEME_NAMES = Object.keys(THEMES);
  const SURFACE_SELECTOR = [
    '.topbar', '.scan-chip', '.storage-card', '.category-card', '.quick-tool', '.bottom-nav', '.loading-card',
    '.file-table-scroll', '.file-card', '.file-table-head', '.page-intro', '.stat-card', '.map-card',
    '.empty-card', '.subpage-header', '.csm-sheet', '.csm-dialog-panel', '.selection-bar', '.csm-drawer',
    '.setting-row', '.ai-settings', '.file-facts', '.viewer-block', '.viewer-empty', '.ai-result',
    '.chat-config', '.chat-plan', '.chat-composer', '.chat-status-bar', '.chat-sessions', '.chat-session-item',
    '.context-menu', '.search-field', '.dialog-picker', '.picker-list', '.start-card', '.scope-notice',
    '.guide-page', '.create-option', '.column-order-list', '.about-hero', '.trash-card', '.option-row',
    '.check-row', '.chat-forwarded', '.chat-bubble.user', '.list-footer', '.analysis-crumbs'
  ].join(',');

  const VERTEX_SHADER = `
    attribute vec2 vertex;
    varying vec2 local;
    varying vec2 uv;
    uniform vec2 size;
    uniform vec2 position;
    uniform vec2 resolution;
    uniform float padding;
    void main() {
      vec2 extent = size + padding * 2.0;
      local = extent * vertex - padding;
      uv = local / extent;
      vec2 clip = (position + local) / resolution;
      gl_Position = vec4(clip.x * 2.0 - 1.0, 1.0 - clip.y * 2.0, 0.0, 1.0);
    }
  `;

  const FRAGMENT_SHADER = `
    precision highp float;
    varying vec2 local;
    varying vec2 uv;
    uniform vec2 resolution;
    uniform vec2 size;
    uniform vec2 position;
    uniform vec2 selectedPosition;
    uniform vec3 pointer;
    uniform vec3 pressPointer;
    uniform vec3 themeColor;
    uniform sampler2D backgroundTexture;
    uniform vec4 radius;
    uniform float lightRadius;
    uniform float lightSpread;
    uniform float intensity;
    uniform float time;
    uniform float padding;
    uniform float pixelScale;

    float roundedSdf(vec2 p, vec2 halfSize, float r) {
      vec2 q = abs(p) - halfSize + r;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }
    float gaussian(vec2 p, vec2 spread) {
      vec2 q = p / max(spread, vec2(0.001));
      return exp(-dot(q, q));
    }
    vec2 roundedNormal(vec2 p, vec2 halfSize, float r) {
      vec2 q = abs(p) - halfSize + r;
      vec2 outside = max(q, 0.0);
      if (dot(outside, outside) > 0.0001) return sign(p) * normalize(outside);
      return q.x > q.y ? vec2(sign(p.x), 0.0) : vec2(0.0, sign(p.y));
    }
    float noise(vec2 p) {
      p = fract(p * vec2(123.34, 345.45));
      p += dot(p, p + 34.345);
      return fract(p.x * p.y);
    }
    void main() {
      vec2 halfSize = size * 0.5;
      vec2 p = local - halfSize;
      vec2 pair = p.y < 0.0 ? radius.xy : radius.zw;
      float corner = p.x < 0.0 ? pair.x : pair.y;
      float d = roundedSdf(p, halfSize, corner);
      float aa = max(0.65, 0.75 / max(pixelScale, 0.75));
      float mask = 1.0 - smoothstep(-aa, aa, d);
      float inside = max(0.0, -d);
      float depth = clamp(min(size.x, size.y) * 0.15, 7.0, 34.0);
      float edge = exp(-inside / max(depth * 0.45, 1.0));
      float body = exp(-inside / max(depth * 1.65, 1.0));
      vec2 pointerLocal = pointer.xy - position;
      vec2 pressLocal = pressPointer.xy - position;
      vec2 selectedLocal = selectedPosition;
      float pointerGlow = pointer.z * intensity * gaussian(local - pointerLocal, vec2(lightSpread));
      float pointerCore = pointer.z * intensity * gaussian(local - pointerLocal, vec2(lightRadius));
      float pressGlow = pressPointer.z * gaussian(local - pressLocal, vec2(lightRadius));
      float pressSpark = pressPointer.z * gaussian(local - pressLocal, vec2(lightRadius * 0.36));
      float selectedGlow = gaussian(local - selectedLocal, vec2(size.x * 0.34, size.y * 0.72)) * step(-1.0, selectedLocal.x);
      float drift = 0.5 + 0.5 * sin(time * 0.65 + uv.x * 5.0);
      float lower = gaussian(vec2(uv.x - (0.54 + 0.12 * sin(time * 0.42)), (1.0 - uv.y) * size.y), vec2(size.x * 0.28, depth * 1.65));
      float upper = gaussian(vec2(uv.x - (0.3 + 0.14 * cos(time * 0.55)), uv.y * size.y), vec2(size.x * 0.34, depth * 1.3));
      float foot = gaussian(vec2((uv.x - 0.5) * size.x, (1.0 - uv.y) * size.y), vec2(size.x * 0.42, depth * 0.62));
      vec2 normal = roundedNormal(p, halfSize, corner);
      float facing = clamp(dot(normal, normalize(vec2(0.62, -0.78))) * 0.5 + 0.5, 0.0, 1.0);
      float fresnel = pow(1.0 - facing, 4.0) * edge;
      vec2 textureUv = (position + local) / resolution + normal * (0.0015 + edge * 0.004);
      vec3 background = texture2D(backgroundTexture, clamp(textureUv, 0.0, 1.0)).rgb;
      vec3 optical = background * 0.16 * (body + pointerGlow * 0.2);
      optical += themeColor * (0.025 + body * 0.02 + lower * 0.16 + upper * 0.055 + foot * 0.12);
      optical += themeColor * (pointerGlow * 0.16 + pointerCore * 0.15 + pressGlow * 0.3 + pressSpark * 0.18 + selectedGlow * 0.08);
      optical += mix(vec3(1.0), themeColor, 0.42) * (fresnel * 0.48 + edge * 0.025);
      optical += mix(vec3(1.0), themeColor, 0.2) * (lower * 0.1 + upper * 0.04 + foot * 0.05);
      optical += vec3(1.0) * pressSpark * 0.2;
      optical *= 0.7 + 0.3 * drift;
      float outside = max(0.0, d);
      float ambient = exp(-outside / max(padding * 0.52, 1.0)) * (0.16 + lower * 0.48 + foot * 0.22 + pointerGlow * 0.32);
      vec3 halo = themeColor * ambient;
      float lightLevel = max(max(halo.r, halo.g), halo.b);
      float alpha = mask * (0.012 + body * 0.008 + edge * 0.07 + fresnel * 0.09) + lightLevel * 0.18 + (pointerCore + pressGlow + pressSpark * 0.6) * 0.12;
      float grain = (noise(floor(gl_FragCoord.xy)) - 0.5) * 0.003;
      vec3 color = max(vec3(0.0), optical + halo + vec3(grain));
      gl_FragColor = vec4(color * alpha, clamp(alpha, 0.0, 0.24)) * mask;
    }
  `;

  const FLOW_VERTEX_SHADER = `
    attribute vec2 vertex;
    varying vec2 uv;
    void main() {
      uv = vertex;
      gl_Position = vec4(vertex * 2.0 - 1.0, 0.0, 1.0);
    }
  `;

  const FLOW_FRAGMENT_SHADER = `
    precision highp float;
    varying vec2 uv;
    uniform vec2 resolution;
    uniform float time;
    uniform vec3 themeColor;
    uniform float lightMode;

    float halo(vec2 p, vec2 center, vec2 radius) {
      vec2 q = (p - center) / radius;
      return exp(-dot(q, q));
    }
    vec3 hash32(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      p3 += dot(p3, p3.yxz + 33.33);
      return fract((p3.xxy + p3.yzz) * p3.zyx);
    }
    vec4 starLayer(vec2 sp, float scale, float presence, float seed, float t, float size) {
      vec2 g = sp * scale + seed;
      vec2 cell = floor(g);
      vec2 f = fract(g);
      vec3 rnd = hash32(cell + seed);
      float present = step(rnd.x, presence);
      float phase = rnd.x * 43.0 + rnd.y * 17.0;
      vec2 sway = 0.055 * vec2(sin(t * 0.06 + phase), cos(t * 0.048 + rnd.z * 29.0));
      vec2 pos = 0.31 + 0.38 * rnd.yz + sway;
      vec2 d = f - pos;
      float dist = length(d);
      float mag = fract(rnd.y * 7.3 + rnd.z * 3.1);
      mag = mag * mag * mag;
      float radius = mix(0.017, 0.044, mag) * size;
      float core = exp(-dist * dist / (radius * radius));
      float glow = exp(-dist * dist / (radius * radius * 4.2)) * 0.26;
      float width = radius * 0.50;
      float length = radius * 4.4;
      float spikeH = exp(-d.y * d.y / (width * width)) * exp(-abs(d.x) / length);
      float spikeV = exp(-d.x * d.x / (width * width)) * exp(-abs(d.y) / length);
      float spikes = (spikeH + spikeV) * smoothstep(0.10, 0.48, mag) * 0.62;
      float bright = mix(0.34, 1.0, mag);
      float twinkle = 0.66 + 0.34 * sin(t * (0.55 + 1.8 * fract(rnd.y * 9.1)) + rnd.z * 37.0)
                          * (0.72 + 0.28 * sin(t * (0.19 + 0.33 * fract(rnd.z * 5.3)) + rnd.x * 23.0));
      float cellFade = smoothstep(0.0, 0.11, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
      float alpha = present * (core + glow + spikes) * bright * twinkle * cellFade;
      float temp = fract(rnd.x * 3.7 + rnd.y * 1.9);
      vec3 tint = mix(mix(vec3(0.74, 0.85, 1.0), vec3(0.98, 0.97, 0.99), clamp(temp / 0.55, 0.0, 1.0)),
                      mix(vec3(0.98, 0.97, 0.99), vec3(1.0, 0.85, 0.64), clamp((temp - 0.55) / 0.45, 0.0, 1.0)),
                      step(0.55, temp));
      return vec4(tint, alpha);
    }
    void main() {
      vec2 p = uv;
      float t = time;
      float aspect = resolution.x / max(resolution.y, 1.0);
      float slantA = 0.46 / max(aspect, 0.45);
      float slantB = 0.38 / max(aspect, 0.45);
      float slantC = 0.28 / max(aspect, 0.45);
      float tilt = min(aspect, 1.4);
      vec3 primary = mix(themeColor, vec3(1.0, 0.96, 1.0), 0.16);
      vec3 secondary = mix(vec3(0.26, 0.66, 0.95), themeColor, 0.18);
      vec3 teal = mix(vec3(0.20, 0.82, 0.68), themeColor, 0.08);
      vec3 pearl = mix(themeColor, vec3(0.96, 0.985, 1.0), 0.78);

      vec2 cloudA = vec2(0.26 + 0.10 * sin(t * 0.13 + 0.4), 0.66 + 0.07 * cos(t * 0.11 + 1.3));
      vec2 cloudB = vec2(0.76 + 0.09 * cos(t * 0.10 + 2.1), 0.32 + 0.08 * sin(t * 0.12 + 0.8));
      vec2 cloudC = vec2(0.52 + 0.10 * sin(t * 0.08 + 2.6), 0.54 + 0.06 * cos(t * 0.09 + 0.2));
      float glowA = halo(p, cloudA, vec2(0.46, 0.32));
      float glowB = halo(p, cloudB, vec2(0.42, 0.30));
      float glowC = halo(p, cloudC, vec2(0.34, 0.27));

      float waveA = 0.62 + 0.50 * tilt * (p.x - 0.5)
                         + 0.145 * sin(p.x * 5.2 + t * 0.21 + 0.5)
                         + 0.055 * sin(p.x * 10.6 - t * 0.15 + 1.9)
                         + 0.020 * sin(p.x * 21.0 + t * 0.10 + 0.4);
      float distA = p.y - waveA;
      float tailA = 0.27 + 0.055 * sin(p.x * 4.2 - t * 0.11 + 1.2);
      float downWidthA = 0.040 + 0.008 * sin(p.x * 5.5 - t * 0.08 + 0.4);
      float upA = exp(-max(distA, 0.0) * max(distA, 0.0) / (tailA * tailA));
      float downA = exp(-max(-distA, 0.0) * max(-distA, 0.0) / (downWidthA * downWidthA));
      float haloA = exp(-(distA * distA) / 0.0169);
      float rayA = p.x + slantA * p.y;
      float stripeA = 0.48 + 0.24 * sin(rayA * 21.0 + t * 0.17 + 0.3)
                           + 0.16 * sin((p.x - slantA * 0.72 * p.y) * 43.0 - t * 0.12 + 2.0)
                           + 0.09 * sin((p.x + slantA * 0.42 * p.y) * 73.0 + t * 0.08 + 0.8)
                           + 0.05 * sin((p.x - slantA * 0.35 * p.y) * 113.0 - t * 0.045 + 1.2);
      float foldA = 0.72 + 0.28 * sin(p.x * 6.5 - p.y * 1.8 - t * 0.09 + 0.7);
      float raysA = pow(max(stripeA, 0.0), 1.25) * foldA;
      float fadeAx = smoothstep(0.0, 0.26, p.x) * smoothstep(1.0, 0.74, p.x);
      float fadeAy = smoothstep(0.0, 0.20, p.y) * smoothstep(1.0, 0.80, p.y);
      float curtainA = (upA * downA * 0.86 + haloA * 0.20) * raysA * fadeAx * fadeAy;

      float waveB = 0.43 - 0.40 * tilt * (p.x - 0.5)
                         + 0.160 * sin(p.x * 4.1 - t * 0.18 + 2.4)
                         + 0.055 * sin(p.x * 8.7 + t * 0.13 + 0.8)
                         + 0.020 * sin(p.x * 18.0 - t * 0.09 + 1.8);
      float distB = p.y - waveB;
      float tailB = 0.24 + 0.05 * sin(p.x * 3.8 + t * 0.10 + 0.5);
      float downWidthB = 0.045 + 0.008 * sin(p.x * 4.9 + t * 0.07 + 1.6);
      float upB = exp(-max(distB, 0.0) * max(distB, 0.0) / (tailB * tailB));
      float downB = exp(-max(-distB, 0.0) * max(-distB, 0.0) / (downWidthB * downWidthB));
      float haloB = exp(-(distB * distB) / 0.0196);
      float rayB = p.x - slantB * p.y;
      float stripeB = 0.47 + 0.24 * sin(rayB * 17.0 - t * 0.15 + 1.1)
                           + 0.17 * sin((p.x + slantB * 0.68 * p.y) * 37.0 + t * 0.11 + 0.4)
                           + 0.10 * sin((p.x - slantB * 0.40 * p.y) * 67.0 + t * 0.07 + 2.6)
                           + 0.05 * sin((p.x + slantB * 0.30 * p.y) * 103.0 - t * 0.04);
      float foldB = 0.70 + 0.30 * sin(p.x * 5.6 + p.y * 1.4 + t * 0.08 + 2.1);
      float raysB = pow(max(stripeB, 0.0), 1.25) * foldB;
      float fadeBx = smoothstep(0.0, 0.24, p.x) * smoothstep(1.0, 0.76, p.x);
      float fadeBy = smoothstep(0.0, 0.18, p.y) * smoothstep(1.0, 0.80, p.y);
      float curtainB = (upB * downB * 0.82 + haloB * 0.18) * raysB * fadeBx * fadeBy;

      float waveC = 0.76 + 0.30 * tilt * (p.x - 0.5)
                         + 0.09 * sin(p.x * 3.6 + t * 0.12 + 1.7)
                         + 0.04 * sin(p.x * 8.1 - t * 0.10 + 0.2);
      float distC = p.y - waveC;
      float upC = exp(-max(distC, 0.0) * max(distC, 0.0) / 0.0324);
      float downC = exp(-max(-distC, 0.0) * max(-distC, 0.0) / 0.0036);
      float haloC = exp(-(distC * distC) / 0.0121);
      float rayC = p.x + slantC * p.y;
      float stripeC = 0.52 + 0.25 * sin(rayC * 15.0 + t * 0.10 + 2.0)
                           + 0.15 * sin((p.x - slantC * 0.55 * p.y) * 33.0 - t * 0.08 + 0.5)
                           + 0.08 * sin((p.x + slantC * 0.30 * p.y) * 59.0 + t * 0.06 + 1.4);
      float foldC = 0.74 + 0.26 * sin(p.x * 4.8 - p.y * 1.2 - t * 0.07 + 0.4);
      float raysC = pow(max(stripeC, 0.0), 1.2) * foldC;
      float fadeCx = smoothstep(0.0, 0.22, p.x) * smoothstep(1.0, 0.78, p.x);
      float fadeCy = smoothstep(0.0, 0.18, p.y) * smoothstep(1.0, 0.82, p.y);
      float curtainC = (upC * downC * 0.84 + haloC * 0.16) * raysC * fadeCx * fadeCy;

      vec3 starTint = mix(vec3(0.90, 0.95, 1.0), pearl, 0.30);
      vec2 skyPoint = vec2(p.x * aspect, p.y);
      vec2 starFlow = vec2(t * 0.0030, t * 0.0009);
      vec4 starDust = starLayer(skyPoint + starFlow * 0.45, 57.0, 0.16, 3.7, t, 0.86);
      vec4 starSmall = starLayer(skyPoint + starFlow * 0.70, 27.0, 0.34, 11.3, t, 1.0);
      vec4 starBright = starLayer(skyPoint + starFlow, 12.0, 0.42, 23.9, t, 1.04);
      vec3 starValue = starDust.rgb * starDust.a * 0.30
                     + starSmall.rgb * starSmall.a * 0.52
                     + starBright.rgb * starBright.a;
      float starWash = clamp(curtainA * 0.8 + curtainB * 0.7, 0.0, 1.0);
      float starMask = smoothstep(0.06, 0.30, p.y) * (1.0 - 0.55 * starWash);
      vec3 starLight = starTint * starValue * starMask;
      float mist = 0.84 + 0.10 * sin(p.x * 4.7 + p.y * 3.3 + t * 0.09)
                       + 0.06 * sin(p.x * 9.3 - p.y * 6.1 - t * 0.06 + 1.5);
      float margin = min(min(p.x, 1.0 - p.x), min(p.y, 1.0 - p.y));
      float safe = smoothstep(0.0, 0.17, margin);
      vec3 light = primary * (glowA * 0.26 + curtainA * 0.78)
                 + secondary * (glowB * 0.24 + curtainB * 0.74)
                 + teal * (curtainC * 0.52 + glowC * 0.10)
                 + pearl * (curtainA * 0.10 + curtainB * 0.08 + curtainC * 0.06)
                 + starLight * mix(0.62, 0.10, lightMode);
      light *= mist * safe;

      float gain = mix(0.90, 0.48, lightMode);
      vec3 premult = clamp(light * gain, 0.0, 0.82);
      float alpha = max(premult.r, max(premult.g, premult.b));
      gl_FragColor = vec4(premult, alpha);
    }
  `;

  class FlowRenderer {
    constructor(canvas, onState) {
      this.canvas = canvas;
      this.onState = onState;
      this.gl = null;
      this.program = null;
      this.buffer = null;
      this.uniforms = {};
      this.width = 0;
      this.height = 0;
      this.ready = false;
      this.contextLost = event => {
        event.preventDefault();
        this.ready = false;
        this.onState?.(false);
      };
      this.contextRestored = () => { this.init(); };
      canvas.addEventListener('webglcontextlost', this.contextLost, false);
      canvas.addEventListener('webglcontextrestored', this.contextRestored, false);
      this.init();
    }
    init() {
      try {
        const gl = this.canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
        if (!gl) throw new Error('WebGL 不可用');
        const compile = (type, source) => {
          const shader = gl.createShader(type);
          gl.shaderSource(shader, source);
          gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || '着色器编译失败');
          return shader;
        };
        const vertex = compile(gl.VERTEX_SHADER, FLOW_VERTEX_SHADER);
        const fragment = compile(gl.FRAGMENT_SHADER, FLOW_FRAGMENT_SHADER);
        const program = gl.createProgram();
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || '着色器链接失败');
        gl.useProgram(program);
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        const attribute = gl.getAttribLocation(program, 'vertex');
        gl.enableVertexAttribArray(attribute);
        gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
        this.uniforms = {};
        for (const name of ['resolution', 'time', 'themeColor', 'lightMode']) {
          this.uniforms[name] = gl.getUniformLocation(program, name);
        }
        gl.disable(gl.BLEND);
        this.gl = gl;
        this.program = program;
        this.buffer = buffer;
        this.width = this.canvas.width || 0;
        this.height = this.canvas.height || 0;
        if (this.width && this.height) gl.viewport(0, 0, this.width, this.height);
        this.ready = true;
        this.onState?.(true);
      } catch (error) {
        this.ready = false;
        this.onState?.(false);
      }
    }
    resize(cssWidth, cssHeight) {
      if (!this.ready) return;
      const ratio = Math.min(1, 960 / Math.max(cssWidth, cssHeight, 1));
      const width = Math.max(48, Math.round(cssWidth * ratio));
      const height = Math.max(48, Math.round(cssHeight * ratio));
      if (this.width === width && this.height === height) return;
      this.width = width;
      this.height = height;
      this.canvas.width = width;
      this.canvas.height = height;
      this.gl.viewport(0, 0, width, height);
    }
    draw(time, rgb, lightMode) {
      const gl = this.gl;
      if (!gl || !this.ready || !this.width || !this.height) return;
      gl.useProgram(this.program);
      gl.uniform2f(this.uniforms.resolution, this.width, this.height);
      gl.uniform1f(this.uniforms.time, time);
      gl.uniform3f(this.uniforms.themeColor, rgb[0], rgb[1], rgb[2]);
      gl.uniform1f(this.uniforms.lightMode, lightMode ? 1 : 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    dispose() {
      this.canvas.removeEventListener('webglcontextlost', this.contextLost);
      this.canvas.removeEventListener('webglcontextrestored', this.contextRestored);
      const gl = this.gl;
      if (gl) {
        if (this.buffer) gl.deleteBuffer(this.buffer);
        if (this.program) gl.deleteProgram(this.program);
      }
      this.ready = false;
      this.gl = null;
      this.program = null;
      this.buffer = null;
    }
  }

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const approach = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  class LightSource {
    constructor(type) {
      this.type = type;
      this.x = 0; this.y = 0; this.z = 0;
      this.tx = 0; this.ty = 0; this.tz = 0;
      this.radius = 32; this.spread = 120; this.decay = 6;
      this.age = 1; this.life = 0;
    }
    move(x, y, strength, life = 0) {
      this.tx = x; this.ty = y; this.tz = strength;
      this.radius = this.type === 'press' ? 18 : 34;
      this.spread = this.type === 'press' ? 72 : 144;
      this.decay = strength > 0 ? 13 : 6;
      this.age = 0; this.life = life;
    }
    update(dt) {
      const before = Math.abs(this.tz - this.z) + Math.abs(this.tx - this.x) + Math.abs(this.ty - this.y);
      this.x = approach(this.x, this.tx, this.decay, dt);
      this.y = approach(this.y, this.ty, this.decay, dt);
      this.z = approach(this.z, this.tz, this.tz > 0 ? 14 : 6, dt);
      this.age += dt;
      if (this.life > 0) {
        this.life -= dt;
        if (this.life <= 0) this.tz = 0;
      }
      return before > 0.0005 || this.life > 0;
    }
  }

  class ThemeManager {
    constructor(host) {
      this.host = host;
      this.current = THEMES[host.getAttribute('theme')] ? host.getAttribute('theme') : 'ice';
      this.rgb = [...THEMES[this.current].rgb];
    }
    set(name) {
      if (!THEMES[name]) return;
      this.current = name;
      this.host.dataset.opticalTheme = name;
      this.host.style.setProperty('--optical-accent', THEMES[name].accent);
      this.host.style.setProperty('--optical-rgb', THEMES[name].rgb.map(value => Math.round(value * 255)).join(' '));
      this.host.style.setProperty('--optical-light', THEMES[name].light);
      if (this.host.engine?.reducedMotion) this.rgb = [...THEMES[name].rgb];
    }
    update(dt) {
      const target = THEMES[this.current].rgb;
      let moving = false;
      for (let index = 0; index < 3; index += 1) {
        const next = approach(this.rgb[index], target[index], 12, dt);
        moving ||= Math.abs(next - this.rgb[index]) > 0.0002;
        this.rgb[index] = next;
      }
      return moving;
    }
  }

  class OpticalEngine {
    constructor(host) {
      this.host = host;
      host.engine = this;
      this.theme = new ThemeManager(host);
      this.lights = [new LightSource('pointer'), new LightSource('press'), new LightSource('ambient')];
      this.items = [];
      this.boundItems = new Map();
      this.selected = null;
      this.pointerInside = false;
      this.time = 0;
      this.previous = 0;
      this.lastFlowFrame = 0;
      this.haloTime = 18;
      this.lastHaloFrame = 0;
      this.flowDirty = false;
      this.flowRender = null;
      this.flowCanvas = null;
      this.flowActive = false;
      this.frame = 0;
      this.environmentDirty = true;
      this.resizeDirty = true;
      this.needsDraw = true;
      this.disposed = false;
      this.reducedMotion = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      const initialColorMode = host.getAttribute('color-mode');
      this.colorMode = initialColorMode === 'light' || initialColorMode === 'dark' ? initialColorMode : '';
      this.diagnostics = { webgl: false, shaderLinked: false, context: '', drawCount: 0, frames: 0, dynamicLights: 0, fallback: false, flow: 'fallback', theme: this.theme.current, reducedMotion: this.reducedMotion };
      this.onFrame = this.onFrame.bind(this);
      this.onResize = this.onResize.bind(this);
      this.onMutate = this.onMutate.bind(this);
      this.onVisibility = this.onVisibility.bind(this);
      this.refreshTargets = this.refreshTargets.bind(this);
      this.setupCanvases();
      this.syncFlowMode();
      this.environment.style.mixBlendMode = 'normal';
      this.setupEvents();
      this.initWebGL();
      this.refreshTargets();
      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(host);
      this.mutationObserver = new MutationObserver(this.onMutate);
      this.mutationObserver.observe(host, { childList: true, subtree: true });
      globalThis.__CSM_OPTICAL__ = this.diagnostics;
      this.wake();
    }
    ensureFlowRenderer() {
      if (!this.flowCanvas || this.flowRender) return;
      this.flowRender = new FlowRenderer(this.flowCanvas, ready => {
        if (!this.flowActive) return;
        this.host.dataset.flow = ready ? 'gl' : 'fallback';
        this.diagnostics.flow = ready ? 'webgl' : 'fallback';
        this.flowDirty = true;
        this.wake();
      });
    }
    syncFlowMode() {
      const active = this.colorMode === 'dark';
      this.flowActive = active;
      const flow = this.host.shadowRoot.querySelector('.flow');
      if (flow) flow.hidden = !active;
      if (active) {
        this.ensureFlowRenderer();
        return;
      }
      if (this.flowRender) {
        this.flowRender.dispose();
        this.flowRender = null;
      }
      this.host.dataset.flow = 'off';
      this.diagnostics.flow = 'off';
      this.flowDirty = false;
    }
    setupCanvases() {
      this.environment = this.host.shadowRoot.querySelector('.optical-environment');
      this.canvas = this.host.shadowRoot.querySelector('.optical-webgl');
      this.flowCanvas = this.host.shadowRoot.querySelector('.flow-canvas');
      this.contextLost = (event) => {
        event.preventDefault();
        this.diagnostics.webgl = false;
        this.diagnostics.fallback = true;
        this.host.dataset.opticalFallback = 'true';
        this.canvas.hidden = true;
        this.needsDraw = false;
      };
      this.contextRestored = () => {
        this.initWebGL();
        this.resizeDirty = true;
        this.wake();
      };
      this.canvas.addEventListener('webglcontextlost', this.contextLost, false);
      this.canvas.addEventListener('webglcontextrestored', this.contextRestored, false);
    }
    setupEvents() {
      this.host.addEventListener('scroll', this.onResize, { passive: true });
      window.addEventListener('resize', this.onResize, { passive: true });
      window.addEventListener('scroll', this.onResize, { passive: true, capture: true });
      document.addEventListener('visibilitychange', this.onVisibility);
      this.motionChange = () => {
        this.reducedMotion = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
        this.diagnostics.reducedMotion = this.reducedMotion;
        this.wake();
      };
      this.motionQuery = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
      this.motionQuery?.addEventListener?.('change', this.motionChange);
    }
    initWebGL() {
      try {
        const gl = this.gl = this.canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
        if (!gl) throw new Error('WebGL 不可用');
        const vertex = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER);
        const fragment = this.compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
        const program = gl.createProgram();
        gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
        gl.deleteShader(vertex); gl.deleteShader(fragment);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'GLSL 链接失败');
        this.program = program;
        gl.useProgram(program);
        this.buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        const attribute = gl.getAttribLocation(program, 'vertex');
        gl.enableVertexAttribArray(attribute);
        gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
        this.uniforms = {};
        for (const name of ['resolution', 'size', 'position', 'radius', 'lightRadius', 'lightSpread', 'pointer', 'pressPointer', 'intensity', 'themeColor', 'time', 'selectedPosition', 'padding', 'pixelScale', 'backgroundTexture']) {
          this.uniforms[name] = gl.getUniformLocation(program, name);
        }
        this.texture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.uniform1i(this.uniforms.backgroundTexture, 0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.clearColor(0, 0, 0, 0);
        this.diagnostics.webgl = true;
        this.diagnostics.shaderLinked = true;
        this.diagnostics.context = gl.getParameter(gl.VERSION) || 'WebGL';
        this.diagnostics.fallback = false;
        this.host.dataset.webgl = 'ready';
        delete this.host.dataset.opticalFallback;
        this.canvas.hidden = false;
      } catch (error) {
        this.diagnostics.webgl = false;
        this.diagnostics.shaderLinked = false;
        this.diagnostics.fallback = true;
        this.diagnostics.context = error instanceof Error ? error.message : String(error);
        this.host.dataset.webgl = 'fallback';
        this.host.dataset.opticalFallback = 'true';
        this.canvas.hidden = true;
      }
    }
    compileShader(type, source) {
      const shader = this.gl.createShader(type);
      this.gl.shaderSource(shader, source);
      this.gl.compileShader(shader);
      if (!this.gl.getShaderParameter(shader, this.gl.COMPILE_STATUS)) {
        const message = this.gl.getShaderInfoLog(shader) || 'GLSL 编译失败';
        this.gl.deleteShader(shader);
        throw new Error(message);
      }
      return shader;
    }
    bindItem(item) {
      if (this.boundItems.has(item)) return;
      const move = event => { if (event.pointerType === 'mouse') this.pointerMove(item, event); };
      const enter = move;
      const down = event => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (this.reducedMotion) return;
        this.lights[1].move(event.clientX, event.clientY, 0.34, 0.46);
        this.wake();
      };
      const up = () => { this.lights[1].tz = 0; this.lights[1].life = 0; this.wake(); };
      const leave = () => { up(); if (this.selected !== item) return; this.selected = null; this.lights[0].tz = 0; if (this.reducedMotion) this.lights[0].z = 0; this.wake(); };
      const cancel = leave;
      item.addEventListener('pointerenter', enter);
      item.addEventListener('pointermove', move);
      item.addEventListener('pointerdown', down);
      item.addEventListener('pointerup', up);
      item.addEventListener('pointerleave', leave);
      item.addEventListener('pointercancel', cancel);
      this.boundItems.set(item, { move, enter, down, up, leave, cancel });
    }
    unbindItem(item) {
      const listeners = this.boundItems.get(item);
      if (!listeners) return;
      if (this.selected === item) listeners.leave();
      for (const [type, listener] of Object.entries(listeners)) item.removeEventListener(`pointer${type}`, listener);
      this.boundItems.delete(item);
    }
    pointerMove(item, event) {
      const rect = this.host.getBoundingClientRect();
      this.lights[0].move(event.clientX, event.clientY, this.reducedMotion ? 0.16 : 0.32);
      if (this.reducedMotion) {
        this.lights[0].x = event.clientX;
        this.lights[0].y = event.clientY;
        this.lights[0].z = this.lights[0].tz;
      }
      this.selected = item;
      this.pointerInside = true;
      this.lastPointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      this.wake();
    }
    onResize() { this.resizeDirty = true; this.wake(); }
    onMutate(records) {
      if (records.length && records.every(record => record.target.closest?.('.file-table-scroll, .file-table-scroll + .list-footer, .space-strip'))) return;
      this.resizeDirty = true;
      this.refreshTargets();
      this.wake();
    }
    onVisibility() { if (!document.hidden) { this.resizeDirty = true; this.wake(); } }
    refreshTargets() {
      const candidates = new Set([...this.host.querySelectorAll(SURFACE_SELECTOR)].filter(item => item.isConnected && !item.closest('.subpage-settings') && !item.closest('.file-table-scroll, .file-table-scroll + .list-footer') && item.getClientRects().length));
      const next = [...candidates].filter(item => item.classList.contains('bottom-nav') || item.classList.contains('loading-card') || (() => {
        let parent = item.parentElement;
        while (parent && parent !== this.host) {
          if (candidates.has(parent)) return false;
          parent = parent.parentElement;
        }
        return true;
      })());
      for (const item of next) this.bindItem(item);
      for (const item of this.items) if (!next.includes(item)) this.unbindItem(item);
      this.items = next;
      this.resizeDirty = true;
    }
    resize() {
      const hostRect = this.host.getBoundingClientRect();
      const pad = 128;
      const left = Math.max(0, Math.min(pad, Math.floor(hostRect.left)));
      const top = pad;
      const width = Math.max(1, hostRect.width + left + Math.min(pad, Math.max(0, innerWidth - hostRect.right)));
      const height = Math.max(1, hostRect.height + pad * 2);
      const scale = Math.min(1.35, Math.max(1, devicePixelRatio || 1), Math.sqrt(2600000 / (width * height)), 3072 / Math.max(width, height));
      this.width = width; this.height = height; this.pad = pad; this.left = left;
      for (const item of this.items) {
        const rect = item.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const style = getComputedStyle(item);
        const limit = Math.min(rect.width, rect.height) / 2;
        const radii = [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomLeftRadius, style.borderBottomRightRadius]
          .map(value => Math.min(limit, parseFloat(value) || 0));
        item.__csmOpticalRect = { x: rect.left - hostRect.left + left, y: rect.top - hostRect.top + top, w: rect.width, h: rect.height, radii };
      }
      for (const canvas of [this.canvas, this.environment]) {
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        canvas.style.left = `${-left}px`;
        canvas.style.top = `${-pad}px`;
        const w = Math.round(width * scale), h = Math.round(height * scale);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
      }
      this.scale = scale;
      if (this.gl && this.diagnostics.webgl) {
        this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        this.gl.uniform2f(this.uniforms.resolution, width, height);
      }
      const viewportWidth = Math.max(1, globalThis.innerWidth || hostRect.width || 1);
      const viewportHeight = Math.max(1, globalThis.innerHeight || hostRect.height || 1);
      if (this.flowActive) {
        this.flowRender?.resize(viewportWidth, viewportHeight);
        this.flowDirty = true;
      }
      this.drawEnvironment();
      this.resizeDirty = false;
    }
    drawEnvironment() {
      const ctx = this.environment.getContext('2d');
      if (!ctx) return;
      const width = this.environment.width;
      const height = this.environment.height;
      const scale = this.scale || 1;
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.scale(scale, scale);
      const theme = THEMES[this.theme.current];
      const [r, g, b] = theme.rgb.map(value => Math.round(value * 255));
      const lightMode = this.colorMode === 'light';
      ctx.globalCompositeOperation = 'source-over';
      const baseColor = lightMode ? '#f7f3fc' : '#03050b';
      const base = ctx.createLinearGradient(0, 0, this.width * 0.84, this.height);
      base.addColorStop(0, lightMode ? '#fdfbff' : baseColor);
      base.addColorStop(1, lightMode ? '#e4e0ee' : baseColor);
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, this.width, this.height);
      const glow = ctx.createRadialGradient(this.width * 0.5, this.height * 0.56, 0, this.width * 0.5, this.height * 0.56, this.width * 0.82);
      glow.addColorStop(0, `rgba(${r},${g},${b},${lightMode ? '.24' : '.085'})`);
      glow.addColorStop(0.38, `rgba(${r},${g},${b},${lightMode ? '.075' : '.028'})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow; ctx.fillRect(0, 0, this.width, this.height);
      const selectedRect = this.selected?.__csmOpticalRect;
      if (selectedRect) {
        const glow = ctx.createRadialGradient(selectedRect.x + selectedRect.w * 0.5, selectedRect.y + selectedRect.h, 0, selectedRect.x + selectedRect.w * 0.5, selectedRect.y + selectedRect.h, Math.max(120, selectedRect.w * 1.4));
        glow.addColorStop(0, `rgba(${r},${g},${b},${lightMode ? '.36' : '.22'})`);
        glow.addColorStop(.24, `rgba(${r},${g},${b},${lightMode ? '.14' : '.08'})`);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow; ctx.fillRect(0, 0, this.width, this.height);
      }
      const band = ctx.createLinearGradient(0, this.height - 150, 0, this.height);
      band.addColorStop(0, 'rgba(0,0,0,0)');
      band.addColorStop(.62, `rgba(${r},${g},${b},.025)`);
      band.addColorStop(1, `rgba(${r},${g},${b},.1)`);
      ctx.fillStyle = band; ctx.fillRect(0, this.height - 150, this.width, 150);
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
      this.environmentDirty = true;
    }
    wake() {
      this.needsDraw = true;
      if (!this.frame && !this.disposed && !document.hidden) this.frame = requestAnimationFrame(this.onFrame);
    }
    onFrame(now) {
      this.frame = 0;
      if (this.disposed || document.hidden) return;
      const dt = this.previous ? clamp((now - this.previous) / 1000, 0, 0.08) : 0;
      this.previous = now;
      const wasResized = this.resizeDirty;
      const redrawRequested = this.needsDraw;
      if (this.resizeDirty) this.resize();
      const lightChanged = this.lights.map(light => light.update(dt)).some(Boolean);
      const themeChanged = this.theme.update(dt);
      const flowReady = Boolean(this.flowActive && this.flowRender?.ready);
      const surfaceFlow = !this.reducedMotion && this.diagnostics.webgl;
      const flowFrame = surfaceFlow && now - this.lastFlowFrame >= 50;
      if (flowFrame) {
        this.time += this.lastFlowFrame ? Math.min(0.08, (now - this.lastFlowFrame) / 1000) : dt;
        this.lastFlowFrame = now;
      }
      const haloActive = !this.reducedMotion && flowReady;
      if (haloActive && (this.lastHaloFrame === 0 || now - this.lastHaloFrame >= 32)) {
        const elapsed = this.lastHaloFrame ? Math.min(0.1, (now - this.lastHaloFrame) / 1000) : 0;
        this.haloTime += elapsed;
        this.lastHaloFrame = now;
        this.flowDirty = true;
      }
      const renderSurfaces = themeChanged || lightChanged || flowFrame || wasResized || redrawRequested;
      if (renderSurfaces) {
        if (this.environmentDirty || themeChanged || lightChanged || wasResized) this.drawEnvironment();
        this.drawWebGL();
      }
      const renderHalo = flowReady && (this.flowDirty || themeChanged || lightChanged || wasResized || redrawRequested);
      if (renderHalo) {
        this.flowRender.draw(this.haloTime, this.theme.rgb, this.colorMode === 'light');
        this.flowDirty = false;
      }
      if (renderSurfaces || renderHalo) {
        this.needsDraw = false;
        this.diagnostics.frames += 1;
      }
      this.diagnostics.dynamicLights = this.lights.filter(light => light.z > 0.01 || light.tz > 0.01).length;
      const stillDynamic = themeChanged || lightChanged || haloActive || (!this.reducedMotion && this.diagnostics.webgl && this.items.length > 0);
      if (stillDynamic || this.needsDraw) this.frame = requestAnimationFrame(this.onFrame);
      else { this.previous = 0; this.lastHaloFrame = 0; }
    }
    drawWebGL() {
      if (!this.gl || !this.diagnostics.webgl) return;
      const gl = this.gl;
      if (!this.items.length) {
        gl.clear(gl.COLOR_BUFFER_BIT);
        return;
      }
      gl.useProgram(this.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      if (this.environmentDirty) {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.environment);
        this.environmentDirty = false;
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3fv(this.uniforms.themeColor, this.theme.rgb);
      gl.uniform1f(this.uniforms.time, this.time);
      for (const item of this.items) {
        const rect = item.__csmOpticalRect;
        if (!rect) continue;
        const pointer = this.lights[0];
        const localPointer = { x: pointer.x - this.host.getBoundingClientRect().left + this.left, y: pointer.y - this.host.getBoundingClientRect().top + this.pad };
        const selected = item === this.selected ? [rect.w * 0.5, rect.h * 0.5] : [-9999, -9999];
        const active = item === this.selected ? Math.min(1.0, pointer.z + this.lights[1].z * 0.45) : pointer.z * 0.24;
        gl.uniform2f(this.uniforms.size, rect.w, rect.h);
        gl.uniform2f(this.uniforms.position, rect.x, rect.y);
        gl.uniform4fv(this.uniforms.radius, rect.radii);
        gl.uniform3f(this.uniforms.pointer, localPointer.x, localPointer.y, pointer.z);
        const press = this.lights[1];
        const localPress = { x: press.x - this.host.getBoundingClientRect().left + this.left, y: press.y - this.host.getBoundingClientRect().top + this.pad };
        gl.uniform3f(this.uniforms.pressPointer, localPress.x, localPress.y, press.z);
        gl.uniform1f(this.uniforms.lightRadius, press.z > pointer.z ? press.radius : pointer.radius);
        gl.uniform1f(this.uniforms.lightSpread, press.z > pointer.z ? press.spread : pointer.spread);
        gl.uniform1f(this.uniforms.intensity, active);
        gl.uniform2f(this.uniforms.selectedPosition, selected[0], selected[1]);
        gl.uniform1f(this.uniforms.padding, Math.min(128, Math.min(rect.w, rect.h) * 0.42 + 24));
        gl.uniform1f(this.uniforms.pixelScale, this.scale);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        this.diagnostics.drawCount += 1;
      }
      this.diagnostics.theme = this.theme.current;
    }
    setTheme(name) { this.theme.set(name); this.diagnostics.theme = name; this.resizeDirty = true; this.wake(); }
    setColorMode(mode) {
      if (mode !== 'light' && mode !== 'dark') return;
      this.environment.style.mixBlendMode = 'normal';
      this.host.setAttribute('color-mode', mode);
      this.host.dataset.colorMode = mode;
      const changed = mode !== this.colorMode;
      this.colorMode = mode;
      this.syncFlowMode();
      if (!changed) return;
      this.needsDraw = true;
      this.resizeDirty = true;
      this.wake();
    }
    dispose() {
      this.disposed = true;
      cancelAnimationFrame(this.frame);
      this.resizeObserver?.disconnect();
      this.mutationObserver?.disconnect();
      this.host.removeEventListener('scroll', this.onResize);
      window.removeEventListener('resize', this.onResize);
      window.removeEventListener('scroll', this.onResize, true);
      document.removeEventListener('visibilitychange', this.onVisibility);
      this.motionQuery?.removeEventListener?.('change', this.motionChange);
      for (const item of this.items) this.unbindItem(item);
      const gl = this.gl;
      if (gl) {
        if (this.buffer) gl.deleteBuffer(this.buffer);
        if (this.texture) gl.deleteTexture(this.texture);
        if (this.program) gl.deleteProgram(this.program);
      }
      this.canvas.removeEventListener('webglcontextlost', this.contextLost);
      this.canvas.removeEventListener('webglcontextrestored', this.contextRestored);
      this.flowRender?.dispose();
      this.flowRender = null;
      if (this.host.engine === this) this.host.engine = null;
      if (globalThis.__CSM_OPTICAL__ === this.diagnostics) delete globalThis.__CSM_OPTICAL__;
    }
  }

  class OpticalStage extends HTMLElement {
    static get observedAttributes() { return ['theme', 'color-mode']; }
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.innerHTML = `<style>
        :host{display:block;position:relative;isolation:isolate;min-height:100vh;min-height:100dvh;min-height:var(--csm-viewport-height,100dvh);--optical-accent:#66ddf5;--optical-rgb:102 221 245;overflow:clip}
        :host([hidden]){display:none}
        .optical-environment,.optical-webgl,.optical-grid{position:absolute;pointer-events:none;z-index:0;max-width:none}
        .optical-environment{opacity:.95;mix-blend-mode:screen;z-index:0}
        .optical-webgl{z-index:0}
        .optical-grid{display:none}
        .flow{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:0;opacity:1;mix-blend-mode:screen;--wash:.24;--ribbon:.14}
        :host([color-mode="light"]) .flow{opacity:1;mix-blend-mode:normal;--wash:.36;--ribbon:.23}
        :host([data-flow="off"]) .flow,:host([color-mode="light"]) .flow{display:none}
        .flow-canvas{position:absolute;inset:0;display:none;width:100%;height:100%}
        :host([data-flow="gl"]) .flow-canvas{display:block}
        :host([data-flow="gl"]) .flow::before,:host([data-flow="gl"]) .flow::after{display:none}
        .flow::before,.flow::after{content:'';position:absolute;inset:-14% -46%;background:radial-gradient(ellipse 45.333% 16% at 46.667% 40%,rgb(var(--optic-rgb) / var(--wash)),transparent 76%),radial-gradient(ellipse 57.333% 30% at 51.333% 48%,transparent 43%,rgb(var(--optic-rgb) / var(--ribbon)) 58%,transparent 74%);animation:drift 11s ease-in-out infinite alternate}
        .flow::after{background:radial-gradient(ellipse 50% 21% at 55.333% 65%,rgb(94 142 255 / var(--wash)),transparent 78%),radial-gradient(ellipse 45.333% 29% at 46.667% 70%,transparent 45%,rgb(var(--optic-rgb) / var(--ribbon)) 60%,transparent 76%);animation-duration:16s;animation-delay:-9s;animation-direction:alternate-reverse}
        @keyframes drift{0%{transform:translate3d(-8%,-11%,0) rotate(-28deg)}50%{transform:translate3d(5.333%,4%,0) rotate(-8deg) scale(1.1)}100%{transform:translate3d(-2%,13%,0) rotate(22deg)}}
        @media(prefers-reduced-motion:reduce){.flow::before,.flow::after{animation:none}}
        slot{position:relative;z-index:1;display:block}
      </style>
      <svg class="optical-grid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="white" stroke-opacity=".16" stroke-width=".08"/></pattern><radialGradient id="gridFade"><stop offset="0" stop-color="white" stop-opacity=".42"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient></defs><rect width="100" height="100" fill="url(#grid)"/><ellipse cx="50" cy="56" rx="48" ry="40" fill="url(#gridFade)" opacity=".16"/></svg>
      <canvas class="optical-environment" aria-hidden="true"></canvas>
      <div class="flow" aria-hidden="true"><canvas class="flow-canvas"></canvas></div>
      <canvas class="optical-webgl" aria-hidden="true"></canvas>
      <slot></slot>`;
    }
    connectedCallback() {
      if (!this.engine) this.engine = new OpticalEngine(this);
      if (this.hasAttribute('theme')) this.engine.setTheme(this.getAttribute('theme'));
    }
    disconnectedCallback() { this.engine?.dispose(); this.engine = null; }
    attributeChangedCallback(name, oldValue, value) {
      if (oldValue === value) return;
      if (name === 'theme') this.engine?.setTheme(value);
      if (name === 'color-mode') this.engine?.setColorMode(value);
    }
    setColorMode(mode) { this.engine?.setColorMode(mode); }
    set theme(value) { this.setAttribute('theme', value); }
    get theme() { return this.engine?.theme.current || this.getAttribute('theme') || 'rose'; }
    set opticalTheme(value) { this.theme = value; }
    get opticalTheme() { return this.theme; }
  }

  customElements.define('csm-optical-stage', OpticalStage);
  globalThis.CSMOpticalThemes = Object.freeze(THEMES);
  globalThis.CSMOpticalThemeNames = Object.freeze(THEME_NAMES);
})();
