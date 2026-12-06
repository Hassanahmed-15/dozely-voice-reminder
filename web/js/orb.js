// The living orb: a WebGL shader that breathes, listens and speaks. Transparent, so it sits on any background.

const PALETTES = {
  idle: [[0.05, 0.62, 0.48], [0.42, 0.95, 0.80], [0.43, 0.37, 0.99]],
  listening: [[0.03, 0.55, 0.62], [0.45, 1.0, 0.88], [0.30, 0.72, 1.0]],
  thinking: [[0.28, 0.20, 0.75], [0.60, 0.55, 1.0], [0.30, 0.90, 0.75]],
  speaking: [[0.85, 0.40, 0.18], [1.0, 0.80, 0.50], [1.0, 0.45, 0.62]],
  alarm: [[0.75, 0.10, 0.22], [1.0, 0.40, 0.48], [1.0, 0.72, 0.42]],
};

const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform float uLevel; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; uniform float uSwirl;
float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * min(uRes.x, uRes.y)) * 1.25;
  float r = length(uv), ang = atan(uv.y, uv.x), t = uTime * 0.22;
  float n = fbm(vec3(cos(ang) * 1.3, sin(ang) * 1.3, t * (1.0 + uSwirl)));
  float R = 0.80 + 0.03 * sin(t * 2.3) + (0.09 + 0.40 * uLevel) * (n - 0.5);
  float d = r - R;
  vec3 p = vec3(uv * 1.6, t * 0.9);
  float m1 = fbm(p + 1.6 * fbm(p + vec3(0.0, 0.0, t * (1.0 + 2.0 * uSwirl))));
  vec3 col = mix(uC1, uC2, smoothstep(0.25, 0.85, m1));
  col = mix(col, uC3, smoothstep(0.5, 0.95, fbm(p * 1.8 + 3.0 + t)));
  float inside = smoothstep(0.012, -0.012, d);
  float depth = 0.70 + 0.55 * smoothstep(R, 0.0, r);
  float rim = exp(-abs(d) * 26.0) * (0.55 + 0.6 * uLevel);
  float glow = exp(-max(d, 0.0) * 4.0) * (0.25 + 0.55 * uLevel) * (1.0 - inside);
  glow *= smoothstep(1.22, 0.92, r); // fade to nothing before the canvas edge, so no square shows
  vec3 c = col * inside * depth + uC2 * rim + mix(uC1, uC3, 0.5) * glow;
  float a = clamp(inside + rim * 0.9 + glow, 0.0, 1.0);
  gl_FragColor = vec4(c, a);
}`;

export class Orb {
  constructor(canvas) {
    this.canvas = canvas;
    this.level = 0; this.target = 0; this.state = "idle"; this.swirl = 0;
    this.cur = PALETTES.idle.map((c) => c.slice());
    this.start = performance.now();
    this.visible = true;
    const gl = (this.gl = canvas.getContext("webgl", { antialias: true, premultipliedAlpha: true, alpha: true }));
    if (!gl) return this.fallback();
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, "attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }"));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return this.fallback();
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = Object.fromEntries(["uRes", "uTime", "uLevel", "uC1", "uC2", "uC3", "uSwirl"].map((n) => [n, gl.getUniformLocation(prog, n)]));
    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (this.visible) this.loop(); }).observe(canvas);
    this.resize();
    this.loop();
  }

  fallback() {
    this.canvas.style.background = "radial-gradient(circle at 45% 40%, #b5fff0, #2ad3a5 38%, #6d5efc 62%, transparent 64%)";
    this.canvas.style.borderRadius = "50%";
  }
  resize() {
    if (!this.gl) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.round(this.canvas.clientWidth * dpr)), h = Math.max(2, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; this.gl.viewport(0, 0, w, h); }
  }
  setState(s) { if (PALETTES[s]) this.state = s; this.swirl = s === "thinking" ? 1 : s === "alarm" ? 0.6 : 0; }
  setLevel(v) { this.target = Math.max(this.target, Math.max(0, Math.min(1, v))); }
  loop() {
    if (this.running || !this.gl) return;
    this.running = true;
    const tick = (now) => {
      if (!this.visible || !this.canvas.isConnected) { this.running = false; return; }
      this.frame(now);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  frame(now) {
    const gl = this.gl;
    this.level += (this.target - this.level) * 0.2;
    this.target *= 0.9;
    const pal = PALETTES[this.state];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) this.cur[i][j] += (pal[i][j] - this.cur[i][j]) * 0.06;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.u.uTime, (now - this.start) / 1000);
    gl.uniform1f(this.u.uLevel, this.level);
    gl.uniform1f(this.u.uSwirl, this.swirl);
    gl.uniform3fv(this.u.uC1, this.cur[0]); gl.uniform3fv(this.u.uC2, this.cur[1]); gl.uniform3fv(this.u.uC3, this.cur[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
