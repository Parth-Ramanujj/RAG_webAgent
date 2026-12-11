// Zyntral Effects Kit: 3D scenes + motion, driven by data-fx attributes.
// Bundled to public/studio-kit/zyntral-fx.js (IIFE) by scripts/build-kit.mjs.
// Rule for every effect: content is visible without this script. Effects only
// hide things after the kit runs, and every failure falls back to visible.
import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  TorusKnotGeometry,
  WebGLRenderer,
  WireframeGeometry,
} from "three";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger);

const VERSION = "1.0.0";
const cfg = Object.assign(
  {
    palette: ["#7c3aed", "#06b6d4", "#f472b6"],
    motion: "rich", // none | subtle | rich | cinematic
    transition: "fade", // none | fade | slide | curtain
    smooth: true,
    cursor: false,
    progress: false,
    forceFallback: false, // test hook: behave as if WebGL is missing
    reducedMotion: false, // test hook
    noFpsCheck: false,
  },
  window.ZFX_CONFIG || {},
);
const root = document.documentElement;
const reduced =
  cfg.reducedMotion || matchMedia("(prefers-reduced-motion: reduce)").matches;
const LEVELS = ["none", "subtle", "rich", "cinematic"];
const level = reduced
  ? "none"
  : LEVELS.includes(cfg.motion)
    ? cfg.motion
    : "rich";
const motionOn = level !== "none";
const heavy = level === "rich" || level === "cinematic";
const hover = matchMedia("(hover: hover) and (pointer: fine)").matches;
const DUR = { none: 0, subtle: 0.6, rich: 0.9, cinematic: 1.3 }[level];

function report(err, where) {
  const message = `[zyntral-fx] ${where}: ${err && err.message ? err.message : err}`;
  console.warn(message);
  try {
    if (window.parent !== window)
      window.parent.postMessage(
        { type: "zyntral:error", message: message.slice(0, 300) },
        "*",
      );
  } catch {
    /* ignore */
  }
}

// data-fx-foo-bar="1.5" -> { fooBar: 1.5 }
function opts(el) {
  const o = {};
  for (const [k, v] of Object.entries(el.dataset)) {
    if (!k.startsWith("fx") || k === "fx") continue;
    const key = k.slice(2, 3).toLowerCase() + k.slice(3);
    o[key] =
      v === "true"
        ? true
        : v === "false"
          ? false
          : v !== "" && !isNaN(+v)
            ? +v
            : v;
  }
  return o;
}

const FX = {};
const register = (name, fn) => (FX[name] = fn);

function reveal(el) {
  gsap.set(el, { clearProps: "all" });
}

function mount(scope = document) {
  scope.querySelectorAll("[data-fx]").forEach((el) => {
    if (el.dataset.zfxState) return;
    for (const name of el.dataset.fx.trim().split(/\s+/)) {
      const fn = FX[name];
      if (!fn) continue;
      try {
        fn(el, opts(el));
      } catch (err) {
        el.dataset.zfxState = "error";
        reveal(el);
        report(err, name);
      }
    }
    if (!el.dataset.zfxState) el.dataset.zfxState = motionOn ? "on" : "off";
  });
}

/* ------------------------------------------------------------------ 3D */

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}
const lowPower =
  /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) &&
  (navigator.hardwareConcurrency || 8) <= 4;
const canGL = !cfg.forceFallback && !lowPower && hasWebGL();

function colorsOf(o) {
  const list = typeof o.colors === "string" ? o.colors.split(",") : cfg.palette;
  const cols = list
    .map((c) => c.trim())
    .filter((c) => /^#[0-9a-f]{3,8}$/i.test(c));
  while (cols.length < 3)
    cols.push(cfg.palette[cols.length % cfg.palette.length] || "#7c3aed");
  return cols;
}

function fallback(el, cols, why) {
  el.classList.add("zfx-fallback");
  el.style.setProperty("--zfx-c1", cols[0]);
  el.style.setProperty("--zfx-c2", cols[1]);
  el.style.setProperty("--zfx-c3", cols[2]);
  el.dataset.zfxState = "fallback";
  el.dataset.zfxWhy = why;
}

const NOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

let dotTex;
function dot() {
  if (dotTex) return dotTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.4, "rgba(255,255,255,.6)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return (dotTex = new CanvasTexture(c));
}

function points(pos, col, size) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  if (col) g.setAttribute("color", new BufferAttribute(col, 3));
  return new Points(
    g,
    new PointsMaterial({
      size,
      vertexColors: !!col,
      map: dot(),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
}

const fresnel = (c1, c2, power = 2.0, alpha = 0.9) =>
  new ShaderMaterial({
    uniforms: { uC1: { value: c1 }, uC2: { value: c2 }, uT: { value: 0 } },
    transparent: true,
    vertexShader: `varying vec3 vN;varying vec3 vV;varying vec3 vP;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);vP=position;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform vec3 uC1;uniform vec3 uC2;uniform float uT;varying vec3 vN;varying vec3 vV;varying vec3 vP;
      void main(){float f=pow(1.0-max(dot(vN,vV),0.0),${power.toFixed(1)});
      float band=0.5+0.5*sin(vP.y*3.0+uT*1.5);
      vec3 c=mix(uC1,uC2,clamp(f+band*0.25,0.0,1.0));
      gl_FragColor=vec4(c*(0.55+f*1.2),${alpha.toFixed(2)}*(0.35+f));}`,
  });

// Each scene adds objects to s.scene and sets s.update(s, dt).
const SCENES = {
  particles(s, o, C) {
    const n = Math.round(1800 * (o.density || 1));
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 2 + Math.random() * 3.5;
      const t = Math.random() * Math.PI * 2;
      const p = Math.acos(2 * Math.random() - 1);
      pos.set(
        [
          r * Math.sin(p) * Math.cos(t),
          r * Math.sin(p) * Math.sin(t),
          r * Math.cos(p),
        ],
        i * 3,
      );
      const c = C[i % 3];
      col.set([c.r, c.g, c.b], i * 3);
    }
    const p = points(pos, col, 0.06);
    s.scene.add(p);
    s.update = () => {
      p.rotation.y = s.t * 0.08 + s.mx * 0.5;
      p.rotation.x = s.my * 0.3 + s.scroll * 0.6;
    };
  },
  blob(s, o, C) {
    const mat = new ShaderMaterial({
      uniforms: {
        uT: { value: 0 },
        uA: { value: 0.35 },
        uC1: { value: C[0] },
        uC2: { value: C[1] },
        uC3: { value: C[2] },
      },
      vertexShader: `${NOISE}uniform float uT;uniform float uA;varying float vN;varying vec3 vNorm;varying vec3 vV;
        void main(){float n=snoise(normal*1.4+uT*0.35);vN=n;vec3 p=position+normal*n*uA;
        vec4 mv=modelViewMatrix*vec4(p,1.0);vNorm=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`,
      fragmentShader: `uniform vec3 uC1;uniform vec3 uC2;uniform vec3 uC3;varying float vN;varying vec3 vNorm;varying vec3 vV;
        void main(){float f=pow(1.0-max(dot(vNorm,vV),0.0),2.0);vec3 c=mix(uC1,uC2,smoothstep(-0.6,0.6,vN));c=mix(c,uC3,f);gl_FragColor=vec4(c+f*0.25,1.0);}`,
    });
    const m = new Mesh(new IcosahedronGeometry(1.7, 40), mat);
    s.scene.add(m);
    s.update = () => {
      mat.uniforms.uT.value = s.t;
      mat.uniforms.uA.value = 0.3 + s.scroll * 0.25;
      m.rotation.y = s.t * 0.15 + s.mx * 0.6;
      m.rotation.x = s.my * 0.4;
    };
  },
  globe(s, o, C) {
    const g = new Group();
    g.add(
      new LineSegments(
        new WireframeGeometry(new SphereGeometry(2, 24, 16)),
        new LineBasicMaterial({
          color: C[1],
          transparent: true,
          opacity: 0.22,
        }),
      ),
    );
    const n = Math.round(700 * (o.density || 1));
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = i * 2.399963;
      pos.set(
        [Math.cos(th) * r * 2.02, y * 2.02, Math.sin(th) * r * 2.02],
        i * 3,
      );
      const c = C[Math.random() < 0.15 ? 2 : 0];
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.add(points(pos, col, 0.07));
    g.add(
      new Mesh(new SphereGeometry(1.96, 48, 32), fresnel(C[0], C[1], 3.0, 0.5)),
    );
    g.rotation.z = 0.35;
    s.scene.add(g);
    s.update = () => {
      g.rotation.y = s.t * 0.12 + s.mx * 0.5;
      g.rotation.x = s.my * 0.3;
    };
  },
  shapes(s, o, C) {
    s.scene.add(new AmbientLight(0xffffff, 0.5));
    const l1 = new DirectionalLight(C[1], 2.2);
    l1.position.set(3, 4, 5);
    const l2 = new DirectionalLight(C[2], 1.6);
    l2.position.set(-4, -2, 3);
    s.scene.add(l1, l2);
    const geos = [
      new TorusGeometry(0.6, 0.22, 24, 64),
      new IcosahedronGeometry(0.7, 0),
      new OctahedronGeometry(0.65, 0),
      new BoxGeometry(0.9, 0.9, 0.9),
      new TorusKnotGeometry(0.45, 0.15, 96, 16),
      new ConeGeometry(0.55, 1.1, 5),
    ];
    const meshes = geos.map((geo, i) => {
      const m = new Mesh(
        geo,
        new MeshStandardMaterial({
          color: C[i % 3],
          roughness: 0.35,
          metalness: 0.45,
          flatShading: true,
        }),
      );
      const a = (i / geos.length) * Math.PI * 2;
      m.position.set(
        Math.cos(a) * 2.6,
        Math.sin(a) * 1.6,
        -Math.random() * 1.5,
      );
      m.userData.seed = Math.random() * 10;
      s.scene.add(m);
      return m;
    });
    s.update = () => {
      meshes.forEach((m) => {
        const k = m.userData.seed;
        m.rotation.x = s.t * 0.4 + k;
        m.rotation.y = s.t * 0.3 + k;
        m.position.y += Math.sin(s.t + k) * 0.002;
      });
      s.scene.rotation.y = s.mx * 0.35;
      s.scene.rotation.x = s.my * 0.25 + s.scroll * 0.3;
    };
  },
  waves(s, o, C) {
    const geo = new PlaneGeometry(16, 9, 140, 80);
    const mat = new ShaderMaterial({
      uniforms: {
        uT: { value: 0 },
        uC1: { value: C[0] },
        uC2: { value: C[1] },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `${NOISE}uniform float uT;varying float vH;
        void main(){vec3 p=position;float h=snoise(vec3(p.x*0.25,p.y*0.25,uT*0.25))*0.8+sin(p.x*0.6+uT)*0.15;p.z+=h;vH=h;
        vec4 mv=modelViewMatrix*vec4(p,1.0);gl_PointSize=2.2*(6.0/-mv.z);gl_Position=projectionMatrix*mv;}`,
      fragmentShader: `uniform vec3 uC1;uniform vec3 uC2;varying float vH;
        void main(){vec2 d=gl_PointCoord-0.5;if(length(d)>0.5)discard;gl_FragColor=vec4(mix(uC1,uC2,smoothstep(-0.6,0.8,vH)),0.9);}`,
    });
    const p = new Points(geo, mat);
    p.rotation.x = -Math.PI / 2.6;
    p.position.y = -1.2;
    s.scene.add(p);
    s.update = () => {
      mat.uniforms.uT.value = s.t;
      p.rotation.z = s.mx * 0.15;
      s.camera.position.y = s.my * 0.4 + s.scroll * 0.8;
      s.camera.lookAt(0, -0.5, 0);
    };
  },
  galaxy(s, o, C) {
    const n = Math.round(7000 * (o.density || 1));
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const inner = C[0];
    const outer = C[1];
    const tmp = new Color();
    for (let i = 0; i < n; i++) {
      const r = Math.pow(Math.random(), 1.4) * 4.2;
      const arm = ((i % 3) / 3) * Math.PI * 2;
      const a = arm + r * 1.1;
      const j = () =>
        Math.pow(Math.random(), 3) * (Math.random() < 0.5 ? 1 : -1) * 0.5;
      pos.set([Math.cos(a) * r + j(), j() * 0.6, Math.sin(a) * r + j()], i * 3);
      tmp.copy(inner).lerp(outer, r / 4.2);
      col.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    const p = points(pos, col, 0.05);
    p.rotation.x = 0.9;
    s.scene.add(p);
    s.update = () => {
      p.rotation.y = s.t * 0.06;
      p.rotation.x = 0.9 + s.my * 0.3 + s.scroll * 0.4;
      p.rotation.z = s.mx * 0.3;
    };
  },
  torus(s, o, C) {
    const geo = new TorusKnotGeometry(1.15, 0.36, 240, 36);
    const mat = fresnel(C[0], C[1], 2.0, 0.95);
    const m = new Mesh(geo, mat);
    const wire = new Mesh(
      geo,
      new MeshBasicMaterial({
        color: C[2],
        wireframe: true,
        transparent: true,
        opacity: 0.08,
      }),
    );
    wire.scale.setScalar(1.01);
    s.scene.add(m, wire);
    s.update = () => {
      mat.uniforms.uT.value = s.t;
      m.rotation.x = wire.rotation.x = s.t * 0.2 + s.my * 0.5;
      m.rotation.y = wire.rotation.y = s.t * 0.3 + s.mx * 0.5 + s.scroll;
    };
  },
  network(s, o, C) {
    const n = Math.round(90 * Math.min(o.density || 1, 1.5));
    const pos = new Float32Array(n * 3);
    const vel = [];
    for (let i = 0; i < n; i++) {
      pos.set(
        [
          (Math.random() - 0.5) * 8,
          (Math.random() - 0.5) * 5,
          (Math.random() - 0.5) * 3,
        ],
        i * 3,
      );
      vel.push([
        (Math.random() - 0.5) * 0.4,
        (Math.random() - 0.5) * 0.4,
        (Math.random() - 0.5) * 0.2,
      ]);
    }
    const nodes = points(pos, null, 0.14);
    nodes.material.color = C[0];
    const max = n * 12;
    const lp = new Float32Array(max * 6);
    const lg = new BufferGeometry();
    lg.setAttribute("position", new BufferAttribute(lp, 3));
    const lines = new LineSegments(
      lg,
      new LineBasicMaterial({
        color: C[1],
        transparent: true,
        opacity: 0.35,
      }),
    );
    s.scene.add(nodes, lines);
    s.update = (s2, dt) => {
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) {
          pos[i * 3 + k] += vel[i][k] * dt * s.speed;
          const lim = [4, 2.5, 1.5][k];
          if (Math.abs(pos[i * 3 + k]) > lim) vel[i][k] *= -1;
        }
      }
      nodes.geometry.attributes.position.needsUpdate = true;
      let c = 0;
      for (let i = 0; i < n && c < max; i++)
        for (let j = i + 1; j < n && c < max; j++) {
          const dx = pos[i * 3] - pos[j * 3];
          const dy = pos[i * 3 + 1] - pos[j * 3 + 1];
          const dz = pos[i * 3 + 2] - pos[j * 3 + 2];
          if (dx * dx + dy * dy + dz * dz < 2.4) {
            lp.set(
              [
                pos[i * 3],
                pos[i * 3 + 1],
                pos[i * 3 + 2],
                pos[j * 3],
                pos[j * 3 + 1],
                pos[j * 3 + 2],
              ],
              c * 6,
            );
            c++;
          }
        }
      lg.setDrawRange(0, c * 2);
      lg.attributes.position.needsUpdate = true;
      s.scene.rotation.y = s.mx * 0.3;
      s.scene.rotation.x = s.my * 0.2 + s.scroll * 0.3;
    };
  },
  orb(s, o, C) {
    const core = new Mesh(
      new SphereGeometry(1.35, 64, 64),
      fresnel(C[0], C[1], 1.6, 1.0),
    );
    const rings = [0, 1].map((i) => {
      const r = new Mesh(
        new RingGeometry(1.9 + i * 0.45, 1.93 + i * 0.45, 128),
        new MeshBasicMaterial({
          color: C[1 + i],
          transparent: true,
          opacity: 0.55,
          side: DoubleSide,
        }),
      );
      r.rotation.x = Math.PI / 2.2 + i * 0.4;
      return r;
    });
    const n = 500;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2.2 + Math.random() * 1.4;
      pos.set(
        [Math.cos(a) * r, (Math.random() - 0.5) * 0.6, Math.sin(a) * r],
        i * 3,
      );
    }
    const halo = points(pos, null, 0.05);
    halo.material.color = C[2];
    s.scene.add(core, halo, ...rings);
    s.update = () => {
      core.material.uniforms.uT.value = s.t;
      rings[0].rotation.z = s.t * 0.3;
      rings[1].rotation.z = -s.t * 0.2;
      halo.rotation.y = s.t * 0.1;
      s.scene.rotation.y = s.mx * 0.4;
      s.scene.rotation.x = s.my * 0.3 + s.scroll * 0.3;
    };
  },
};

const live = new Set();
const mouse = { x: 0, y: 0 };
addEventListener(
  "pointermove",
  (e) => {
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = (e.clientY / innerHeight) * 2 - 1;
  },
  { passive: true },
);

function makeStage(host, o) {
  const renderer = new WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = "zfx-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.z = o.distance || 6;
  const s = {
    host,
    renderer,
    scene,
    camera,
    t: 0,
    mx: 0,
    my: 0,
    scroll: 0,
    progress: 0,
    speed: o.speed || 1,
    parallax: o.parallax !== false,
    visible: true,
    frames: 0,
    started: 0,
    checked: !!cfg.noFpsCheck,
    update: () => {},
  };
  const resize = () => {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!motionOn) renderer.render(scene, camera);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  const io = new IntersectionObserver(([e]) => (s.visible = e.isIntersecting));
  io.observe(host);
  resize();
  s.dispose = () => {
    ro.disconnect();
    io.disconnect();
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      [].concat(obj.material || []).forEach((m) => m.dispose());
    });
    renderer.dispose();
    if (renderer.forceContextLoss) renderer.forceContextLoss();
    canvas.remove();
    live.delete(s);
  };
  return s;
}

function startScene(host, o, story) {
  const cols = colorsOf(o);
  const name = SCENES[o.scene] ? o.scene : story ? "shapes" : "particles";
  host.dataset.zfxScene = name;
  if (!canGL)
    return fallback(host, cols, cfg.forceFallback ? "forced" : "no-webgl");
  let target = host;
  if (story) {
    target = document.createElement("div");
    target.className = "zfx-story-stage";
    host.prepend(target);
  }
  const s = makeStage(target, o);
  SCENES[name](
    s,
    o,
    cols.map((c) => new Color(c)),
  );
  s.story = story;
  host.zfxStage = s;
  if (story && heavy) {
    ScrollTrigger.create({
      trigger: host,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (st) => (s.progress = st.progress),
    });
  }
  s.update(s, 0);
  s.renderer.render(s.scene, s.camera);
  if (motionOn) live.add(s);
  host.dataset.zfxState = "on";
}

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (document.hidden) return;
  const scroll = Math.min(scrollY / Math.max(innerHeight, 1), 2);
  for (const s of [...live]) {
    if (!s.visible) continue;
    s.t += dt * s.speed * (level === "subtle" ? 0.5 : 1);
    s.mx += ((s.parallax ? mouse.x : 0) - s.mx) * 0.05;
    s.my += ((s.parallax ? mouse.y : 0) - s.my) * 0.05;
    s.scroll = scroll;
    if (s.story) {
      s.camera.position.z = 8 - s.progress * 5;
      s.camera.position.x = Math.sin(s.progress * Math.PI) * 2;
      s.camera.lookAt(0, 0, 0);
    }
    try {
      s.update(s, dt);
      s.renderer.render(s.scene, s.camera);
    } catch (err) {
      report(err, "scene");
      const host = s.story ? s.host.parentElement : s.host;
      s.dispose();
      fallback(host, colorsOf(opts(host)), "error");
      continue;
    }
    if (!s.checked) {
      if (!s.started) s.started = now + 500; // skip shader-compile frames
      if (now > s.started) s.frames++;
      if (now - s.started > 2000) {
        s.checked = true;
        if (s.frames / ((now - s.started) / 1000) < 30) {
          const host = s.story ? s.host.parentElement : s.host;
          s.dispose();
          fallback(host, colorsOf(opts(host)), "slow");
        }
      }
    }
  }
}

register("scene", (el, o) => startScene(el, o, false));
register("camera-story", (el, o) => startScene(el, o, true));

/* -------------------------------------------------------------- motion */

const onView = (el, extra = {}) => ({
  scrollTrigger: { trigger: el, start: "top 88%", once: true, ...extra },
});
const FROM = {
  fade: { opacity: 0 },
  slide: { opacity: 0, y: 48 },
  up: { opacity: 0, y: 48 },
  down: { opacity: 0, y: -48 },
  left: { opacity: 0, x: -56 },
  right: { opacity: 0, x: 56 },
  scale: { opacity: 0, scale: 0.9 },
  blur: { opacity: 0, filter: "blur(14px)" },
};

register("reveal", (el, o) => {
  if (!motionOn) return;
  const type = level === "subtle" ? "fade" : o.type || "slide";
  if (type === "clip") {
    gsap.fromTo(
      el,
      { clipPath: "inset(0 0 100% 0)" },
      {
        clipPath: "inset(0 0 0% 0)",
        duration: DUR,
        delay: o.delay || 0,
        ease: "power3.out",
        clearProps: "clipPath",
        ...onView(el),
      },
    );
    return;
  }
  gsap.from(el, {
    ...(FROM[type] || FROM.slide),
    duration: DUR,
    delay: o.delay || 0,
    ease: "power3.out",
    clearProps: "transform,filter",
    ...onView(el),
  });
});

register("stagger", (el, o) => {
  if (!motionOn || !el.children.length) return;
  gsap.from(el.children, {
    opacity: 0,
    y: level === "subtle" ? 0 : 32,
    duration: DUR,
    ease: "power3.out",
    stagger: o.stagger || 0.09,
    clearProps: "transform",
    ...onView(el),
  });
});

// User-perceived characters (emoji, accents) rather than code points.
const segmenter =
  typeof Intl !== "undefined" && Intl.Segmenter
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;
const graphemes = (s) =>
  segmenter ? [...segmenter.segment(s)].map((x) => x.segment) : [...s];

function splitInto(el, byChars) {
  const units = [];
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 1) return walk(n);
      if (n.nodeType !== 3 || !n.textContent.trim()) return;
      const frag = document.createDocumentFragment();
      n.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part))
          return frag.append(document.createTextNode(part));
        const w = document.createElement("span");
        w.className = "zfx-w";
        // Indic and similar scripts join letters with vowel signs and
        // conjuncts: splitting them shows broken glyphs, so they go by word.
        if (byChars && !/[ऀ-෿฀-໿က-႟]/.test(part)) {
          graphemes(part).forEach((ch) => {
            const c = document.createElement("span");
            c.className = "zfx-wi";
            c.textContent = ch;
            w.append(c);
            units.push(c);
          });
        } else {
          const i = document.createElement("span");
          i.className = "zfx-wi";
          i.textContent = part;
          w.append(i);
          units.push(i);
        }
        frag.append(w);
      });
      n.replaceWith(frag);
    });
  };
  walk(el);
  return units;
}

register("split", (el, o) => {
  if (!motionOn) return;
  const text = el.textContent.replace(/\s+/g, " ").trim();
  if (!text) return;
  el.setAttribute("aria-label", text);
  const units = splitInto(el, o.by === "chars");
  el.querySelectorAll(".zfx-w").forEach((w) =>
    w.setAttribute("aria-hidden", "true"),
  );
  gsap.from(units, {
    yPercent: 110,
    opacity: 0,
    duration: DUR,
    ease: "power4.out",
    stagger: o.by === "chars" ? 0.018 : 0.06,
    ...onView(el, { start: "top 92%" }),
  });
});

register("parallax", (el, o) => {
  if (!heavy) return;
  gsap.to(el, {
    yPercent: -(o.speed || 0.2) * 100,
    ease: "none",
    scrollTrigger: {
      trigger: el,
      start: "top bottom",
      end: "bottom top",
      scrub: true,
    },
  });
});

register("hscroll", (el) => {
  const track = el.querySelector("[data-fx-track]") || el.firstElementChild;
  if (!track) return;
  if (!heavy || innerWidth < 768) {
    el.classList.add("zfx-hscroll-native");
    return;
  }
  el.classList.add("zfx-hscroll");
  const dist = () => Math.max(0, track.scrollWidth - el.clientWidth);
  gsap.to(track, {
    x: () => -dist(),
    ease: "none",
    scrollTrigger: {
      trigger: el,
      start: "top top",
      end: () => "+=" + dist(),
      pin: true,
      scrub: 1,
      invalidateOnRefresh: true,
    },
  });
});

register("counter", (el, o) => {
  if (!motionOn) return;
  const raw = el.textContent.trim();
  const m = raw.match(/^(\D*?)(\d[\d,]*(?:\.\d+)?)(.*)$/s);
  if (!m) return;
  const [, pre, num, post] = m;
  const target = o.to != null ? +o.to : parseFloat(num.replace(/,/g, ""));
  if (!isFinite(target)) return;
  const decimals = (String(o.to ?? num).split(".")[1] || "").length;
  const indian = /\d,\d\d,\d{3}/.test(num);
  const fmt = new Intl.NumberFormat(indian ? "en-IN" : "en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: num.includes(","),
  });
  el.setAttribute("aria-label", raw);
  const v = { n: 0 };
  el.textContent = pre + fmt.format(0) + post;
  gsap.to(v, {
    n: target,
    duration: Math.max(DUR * 2, 1.2),
    ease: "power2.out",
    onUpdate: () => (el.textContent = pre + fmt.format(v.n) + post),
    onComplete: () => (el.textContent = raw),
    ...onView(el),
  });
});

register("marquee", (el, o) => {
  if (!motionOn || el.querySelector(".zfx-marquee-track")) return;
  const track = document.createElement("div");
  track.className = "zfx-marquee-track";
  while (el.firstChild) track.append(el.firstChild);
  const copy = track.cloneNode(true);
  copy.setAttribute("aria-hidden", "true");
  copy.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  const wrap = document.createElement("div");
  wrap.className = "zfx-marquee-inner";
  wrap.append(track, copy);
  el.append(wrap);
  el.classList.add("zfx-marquee");
  el.style.setProperty("--zfx-marquee-dur", `${o.speed || 30}s`);
  if (o.reverse) el.classList.add("zfx-marquee-rev");
});

register("magnetic", (el, o) => {
  if (!heavy || !hover) return;
  const k = o.strength || 0.3;
  el.addEventListener("pointermove", (e) => {
    const r = el.getBoundingClientRect();
    gsap.to(el, {
      x: (e.clientX - r.left - r.width / 2) * k,
      y: (e.clientY - r.top - r.height / 2) * k,
      duration: 0.4,
      ease: "power3.out",
    });
  });
  el.addEventListener("pointerleave", () =>
    gsap.to(el, { x: 0, y: 0, duration: 0.7, ease: "elastic.out(1,0.4)" }),
  );
});

register("tilt", (el, o) => {
  if (!motionOn || !hover) return;
  const max = o.max || 10;
  const glare = document.createElement("span");
  glare.className = "zfx-glare";
  glare.setAttribute("aria-hidden", "true");
  el.classList.add("zfx-tilt");
  el.append(glare);
  el.addEventListener("pointermove", (e) => {
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    gsap.to(el, {
      rotateY: (px - 0.5) * max * 2,
      rotateX: (0.5 - py) * max * 2,
      transformPerspective: 900,
      duration: 0.4,
    });
    glare.style.setProperty("--zfx-gx", `${px * 100}%`);
    glare.style.setProperty("--zfx-gy", `${py * 100}%`);
  });
  el.addEventListener("pointerleave", () =>
    gsap.to(el, { rotateX: 0, rotateY: 0, duration: 0.6, ease: "power3.out" }),
  );
});

let cursorMade = false;
function makeCursor() {
  if (cursorMade || !heavy || !hover) return;
  cursorMade = true;
  const dotEl = document.createElement("div");
  const ring = document.createElement("div");
  dotEl.className = "zfx-cursor-dot";
  ring.className = "zfx-cursor-ring";
  [dotEl, ring].forEach((n) => {
    n.setAttribute("aria-hidden", "true");
    document.body.append(n);
  });
  const xd = gsap.quickTo(dotEl, "x", { duration: 0.1 });
  const yd = gsap.quickTo(dotEl, "y", { duration: 0.1 });
  const xr = gsap.quickTo(ring, "x", { duration: 0.45, ease: "power3.out" });
  const yr = gsap.quickTo(ring, "y", { duration: 0.45, ease: "power3.out" });
  addEventListener(
    "pointermove",
    (e) => {
      xd(e.clientX);
      yd(e.clientY);
      xr(e.clientX);
      yr(e.clientY);
      const t = e.target;
      ring.classList.toggle(
        "is-hover",
        !!(
          t &&
          t.closest &&
          t.closest("a,button,[data-chat],input,select,textarea,[role=button]")
        ),
      );
    },
    { passive: true },
  );
  root.classList.add("zfx-has-cursor");
}
register("cursor", () => makeCursor());

register("spotlight", (el) => {
  el.classList.add("zfx-spotlight");
  el.addEventListener("pointermove", (e) => {
    const r = el.getBoundingClientRect();
    el.style.setProperty("--zfx-mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--zfx-my", `${e.clientY - r.top}px`);
  });
});

register("svg-draw", (el) => {
  if (!motionOn) return;
  const shapes = el.matches("path,line,polyline,polygon,circle,rect,ellipse")
    ? [el]
    : [
        ...el.querySelectorAll(
          "path,line,polyline,polygon,circle,rect,ellipse",
        ),
      ];
  shapes.forEach((p) => {
    if (!p.getTotalLength) return;
    const len = p.getTotalLength();
    gsap.fromTo(
      p,
      { strokeDasharray: len, strokeDashoffset: len },
      {
        strokeDashoffset: 0,
        duration: DUR * 2,
        ease: "power2.inOut",
        clearProps: "strokeDasharray,strokeDashoffset",
        ...onView(el),
      },
    );
  });
});

register("glow", (el) => el.classList.add("zfx-glow"));

register("typewriter", (el, o) => {
  const words = String(o.words || el.textContent)
    .split("|")
    .map((w) => w.trim())
    .filter(Boolean);
  el.setAttribute("aria-label", words.join(", "));
  if (!motionOn || words.length < 1) return;
  const span = document.createElement("span");
  span.setAttribute("aria-hidden", "true");
  el.textContent = "";
  el.append(span);
  el.classList.add("zfx-type");
  let w = 0;
  let i = 0;
  let del = false;
  const tick = () => {
    const word = words[w];
    i += del ? -1 : 1;
    span.textContent = word.slice(0, i);
    let wait = del ? 40 : 85;
    if (!del && i === word.length) {
      if (words.length === 1) return;
      del = true;
      wait = 1600;
    } else if (del && i === 0) {
      del = false;
      w = (w + 1) % words.length;
      wait = 300;
    }
    setTimeout(tick, wait);
  };
  tick();
});

register("mask", (el) => {
  if (!motionOn) return;
  el.classList.add("zfx-mask");
  ScrollTrigger.create({
    trigger: el,
    start: "top 85%",
    once: true,
    onEnter: () => el.classList.add("zfx-in"),
  });
});

let progressMade = false;
function makeProgress() {
  if (progressMade) return;
  progressMade = true;
  const bar = document.createElement("div");
  bar.className = "zfx-progress";
  bar.setAttribute("aria-hidden", "true");
  document.body.append(bar);
  const set = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? Math.min(scrollY / max, 1) : 0})`;
  };
  addEventListener("scroll", set, { passive: true });
  set();
}
register("progress", () => makeProgress());

/* ---------------------------------------------------------- transitions */

function curtain() {
  let c = document.querySelector(".zfx-curtain");
  if (!c) {
    c = document.createElement("div");
    c.className = "zfx-curtain";
    c.setAttribute("aria-hidden", "true");
    c.style.background = cfg.palette[0];
    document.body.append(c);
  }
  return c;
}

function enter() {
  const kind = motionOn ? cfg.transition : "none";
  if (kind === "none") return;
  if (kind === "curtain") {
    const c = curtain();
    gsap.fromTo(
      c,
      { scaleY: 1, transformOrigin: "top" },
      { scaleY: 0, duration: 0.7, ease: "power4.inOut", delay: 0.05 },
    );
  } else {
    const main = document.querySelector("main") || document.body;
    gsap.from(main, {
      opacity: 0,
      y: kind === "slide" ? 24 : 0,
      duration: 0.55,
      ease: "power2.out",
      clearProps: "opacity,transform",
    });
  }
}

// Called by the host bridge before it asks for another page.
function leave(done) {
  let called = false;
  const go = () => {
    if (!called) {
      called = true;
      done();
    }
  };
  const kind = motionOn ? cfg.transition : "none";
  setTimeout(go, 650); // never block navigation on a throttled timer
  if (kind === "none") return go();
  if (kind === "curtain") {
    gsap.fromTo(
      curtain(),
      { scaleY: 0, transformOrigin: "bottom" },
      { scaleY: 1, duration: 0.45, ease: "power4.in", onComplete: go },
    );
  } else {
    gsap.to(document.querySelector("main") || document.body, {
      opacity: 0,
      y: kind === "slide" ? -16 : 0,
      duration: 0.3,
      onComplete: go,
    });
  }
}

/* ----------------------------------------------------------------- init */

let lenis = null;
function init() {
  try {
    root.classList.add("zfx-ready", `zfx-${level}`);
    if (heavy && cfg.smooth !== false) {
      lenis = new Lenis({
        duration: level === "cinematic" ? 1.4 : 1.1,
        smoothWheel: true,
      });
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add((t) => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    }
    if (cfg.cursor) makeCursor();
    if (cfg.progress) makeProgress();
    mount();
    enter();
    requestAnimationFrame(loop);
    const refresh = () => ScrollTrigger.refresh();
    addEventListener("load", refresh);
    if (document.fonts && document.fonts.ready)
      document.fonts.ready.then(refresh);
    addEventListener("pagehide", () => [...live].forEach((s) => s.dispose()));
  } catch (err) {
    report(err, "init");
    root.classList.remove("zfx-ready");
    document.querySelectorAll("[data-fx]").forEach(reveal);
  }
}

window.ZFX = {
  version: VERSION,
  level,
  canGL,
  mount,
  leave,
  names: () => Object.keys(FX),
  scenes: () => Object.keys(SCENES),
  get lenis() {
    return lenis;
  },
};

if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", init);
else init();
