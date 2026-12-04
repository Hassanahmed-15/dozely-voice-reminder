// The living orb: a WebGL shader that breathes, listens and speaks.

const PALETTES = {
  idle: [[0.05, 0.40, 0.36], [0.37, 0.95, 0.78], [0.55, 0.48, 1.0]],
  listening: [[0.04, 0.45, 0.55], [0.45, 1.0, 0.88], [0.30, 0.72, 1.0]],
  thinking: [[0.22, 0.13, 0.55], [0.55, 0.48, 1.0], [0.37, 0.95, 0.78]],
  speaking: [[0.80, 0.36, 0.16], [1.0, 0.82, 0.50], [1.0, 0.46, 0.62]],
  alarm: [[0.55, 0.06, 0.18], [1.0, 0.36, 0.45], [1.0, 0.72, 0.42]],
};

const FRAG = `
precision highp float;
uniform vec2 uRes; uniform vec2 uCenter; uniform float uRadius; uniform float uTime; uniform float uLevel;
uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; uniform float uSwirl;
float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
void main(){
  vec2 uv = (gl_FragCoord.xy - uCenter) / uRadius;
  float r = length(uv), ang = atan(uv.y, uv.x), t = uTime * 0.22;
  float n = fbm(vec3(cos(ang) * 1.3, sin(ang) * 1.3, t * (1.0 + uSwirl)));
  float R = 0.82 + 0.035 * sin(t * 2.3) + (0.10 + 0.42 * uLevel) * (n - 0.5);
  float d = r - R;
  vec3 p = vec3(uv * 1.6, t * 0.9);
  float m1 = fbm(p + 1.6 * fbm(p + vec3(0.0, 0.0, t * (1.0 + 2.0 * uSwirl))));
  vec3 col = mix(uC1, uC2, smoothstep(0.25, 0.85, m1));
  col = mix(col, uC3, smoothstep(0.5, 0.95, fbm(p * 1.8 + 3.0 + t)));
  float inside = smoothstep(0.012, -0.012, d);
  float depth = 0.55 + 0.75 * smoothstep(R, 0.0, r);
  float rim = exp(-abs(d) * 26.0) * (0.55 + 0.6 * uLevel);
  float glow = exp(-max(d, 0.0) * 3.2) * (0.22 + 0.55 * uLevel);
  vec3 c = col * inside * depth + uC2 * rim + mix(uC1, uC3, 0.5) * glow * (1.0 - inside);
  vec2 q = gl_FragCoord.xy / uRes;
  c += vec3(0.010, 0.018, 0.022) * (1.2 - length(q - 0.5));
  gl_FragColor = vec4(c, 1.0);
}`;

export class Orb {
  constructor(canvas, anchor) {
    this.canvas = canvas;
    this.anchor = anchor;
    this.level = 0;
    this.target = 0;
    this.state = "idle";
    this.cur = PALETTES.idle.map((c) => c.slice());
    this.swirl = 0;
    this.start = performance.now();
    this.gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false });
    if (!this.gl) return this.fallback();
    const gl = this.gl;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, "attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }"));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return this.fallback();
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = Object.fromEntries(["uRes", "uCenter", "uRadius", "uTime", "uLevel", "uC1", "uC2", "uC3", "uSwirl"].map((n) => [n, gl.getUniformLocation(prog, n)]));
    addEventListener("resize", () => this.resize());
    this.resize();
    requestAnimationFrame((t) => this.frame(t));
  }

  fallback() {
    this.canvas.style.background = "radial-gradient(circle at 50% 42%, rgba(94,242,200,.55), rgba(139,123,255,.25) 18%, transparent 34%)";
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.6);
    this.dpr = dpr;
    this.canvas.width = Math.round(innerWidth * dpr);
    this.canvas.height = Math.round(innerHeight * dpr);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  setState(s) { if (PALETTES[s]) this.state = s; this.swirl = s === "thinking" ? 1 : s === "alarm" ? 0.6 : 0; }
  setLevel(v) { this.target = Math.max(0, Math.min(1, v)); }

  frame(now) {
    const gl = this.gl;
    this.level += (this.target - this.level) * 0.18;
    this.target *= 0.92;
    const pal = PALETTES[this.state];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) this.cur[i][j] += (pal[i][j] - this.cur[i][j]) * 0.05;
    const rect = this.anchor.getBoundingClientRect();
    const cx = (rect.left + rect.width / 2) * this.dpr;
    const cy = (innerHeight - (rect.top + rect.height / 2)) * this.dpr;
    const radius = (rect.width / 2) * this.dpr;
    gl.uniform2f(this.u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.u.uCenter, cx, cy);
    gl.uniform1f(this.u.uRadius, Math.max(40, radius));
    gl.uniform1f(this.u.uTime, (now - this.start) / 1000);
    gl.uniform1f(this.u.uLevel, this.level);
    gl.uniform1f(this.u.uSwirl, this.swirl);
    gl.uniform3fv(this.u.uC1, this.cur[0]);
    gl.uniform3fv(this.u.uC2, this.cur[1]);
    gl.uniform3fv(this.u.uC3, this.cur[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    requestAnimationFrame((t) => this.frame(t));
  }
}
