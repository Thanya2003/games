/* The mixing bowl: a WebGL2 paint simulation plus an analytic ray-traced scene.
 Pouring amounts are tracked here in plain JS, so the game still works if WebGL is missing. */
import { PAINTS, KS, BAND_RGB, BANDS, mix } from './color.js';

const CAPACITY = 60;                 // ml
const TAP = 0.4;                     // smallest pour, ml
const RATE_MIN = 1.6, RATE_MAX = 8;  // ml per second, ramping up while held
const AREA_PER_ML = 0.06;            // share of the bowl floor one ml covers
const SIZE = 512;                    // simulation texture
const INNER = 0.95, HEIGHT = 0.64, FLOOR = 0.06, TIP_Y = 1.36, RISE = 0.42;
const spotOf = (i) => [(i - 2) * 0.29, -0.1];

const f = (n) => n.toFixed(5);
const perBand = (fn) => Array.from({ length: BANDS }, (_, b) => fn(b)).flat();
const PIGMENT_RGB = PAINTS.flatMap((_, i) => mix(PAINTS.map((__, j) => +(i === j))));

const QUAD = `#version 300 es
  void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.-1., 0., 1.); }`;
const HEAD = `#version 300 es
  precision highp float; precision highp sampler2D;`;

// ---- simulation passes: A = red,yellow,blue,white share; B = black share, coverage ----
const SIM_HEAD = HEAD + `
  uniform sampler2D uA, uB; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB;
  vec2 here(){ return gl_FragCoord.xy / ${SIZE}. * 2. - 1.; }
  void fetch(vec2 p, out vec4 a, out vec4 b){ vec2 uv = p*.5+.5; a = texture(uA, uv); b = texture(uB, uv); }`;

// New paint pushes the old paint outwards, the way ink spreads in paper marbling.
const SPLAT = SIM_HEAD + `
  uniform vec2 uSpot; uniform float uArea; uniform vec4 uInkA; uniform float uInkB;
  void main(){
    vec2 p = here(), d = p - uSpot; float r2 = dot(d,d);
    float joined = 0.; for(int i=1;i<=8;i++) joined += step(.5, texture(uB, (uSpot + d*float(i)/8.5)*.5+.5).g);
    float push = uArea*smoothstep(.70, .95, joined/8.);
    vec4 a, b; fetch(uSpot + d*sqrt(max(0., 1. - push/max(r2,1e-6))), a, b);
    float w = length(vec2(dFdx(r2), dFdy(r2))) + 1e-5;
    float inside = 1. - smoothstep(uArea - w, uArea + w, r2);
    b.g = clamp((b.g-.5)*1.12+.5, 0., 1.);
    oA = mix(a, uInkA, inside); oB = mix(b, vec4(uInkB, 1., 0., 0.), inside);
  }`;

// Puddles creep over bare enamel until they meet.
const SPREAD = SIM_HEAD + `
  void main(){
    ivec2 c = ivec2(gl_FragCoord.xy); oA = texelFetch(uA,c,0); oB = texelFetch(uB,c,0);
    if(oB.g > .5) return;
    vec4 a = vec4(0), b = vec4(0); float n = 0.;
    for(int i=0;i<8;i++){ float t = float(i)*.7854;
      ivec2 q = clamp(c+ivec2(round(vec2(cos(t),sin(t))*2.)), ivec2(0), ivec2(${SIZE - 1}));
      vec4 tb = texelFetch(uB,q,0); if(tb.g > .5){ a += texelFetch(uA,q,0); b += tb; n += 1.; } }
    if(n > 1.5){ oA = a/n; oB = vec4(b.r/n, max(oB.g, n/8.), 0., 0.); }
  }`;

const STIR = SIM_HEAD + `
  uniform vec2 uPaddle, uVel; uniform float uDt, uSpin, uBlend; uniform vec4 uMeanA; uniform float uMeanB;
  vec2 flow(vec2 p){
    vec2 d = p - uPaddle; float r2 = dot(p,p), wall = clamp((1.-r2)*3., 0., 1.);
    float near = exp(-dot(d,d)/.035), wide = exp(-dot(d,d)/.16);
    vec2 curl = vec2(-d.y, d.x) * dot(vec2(-uVel.y,uVel.x), d) * -9.;
    return (uVel*(near*.85 + wide*.18) + curl*near + vec2(-p.y,p.x)*uSpin*(.35+.65*(1.-r2))) * wall;
  }
  void main(){
    vec2 p = here(); vec2 m = p - flow(p)*uDt*.5; vec2 q = p - flow(m)*uDt;
    float l = length(q); if(l > .995) q *= .995/l;
    vec4 a, b; fetch(q, a, b);
    oA = mix(a, uMeanA, uBlend); oB = mix(b, vec4(uMeanB, 1., 0., 0.), uBlend);
  }`;

// Turn pigment shares into visible colour with the same maths the score uses.
const TINT = HEAD + `
  uniform sampler2D uA, uB; uniform vec4 uKa[${BANDS}]; uniform float uKb[${BANDS}]; uniform vec3 uBand[${BANDS}]; out vec4 o;
  void main(){
    ivec2 c = ivec2(gl_FragCoord.xy); vec4 a = max(texelFetch(uA,c,0),0.), b = max(texelFetch(uB,c,0),0.);
    const vec4 S = vec4(${PAINTS.slice(0, 4).map((p) => f(p.strength)).join(',')}); const float SK = ${f(PAINTS[4].strength)};
    a *= S; b.r *= SK; float sum = dot(a,vec4(1)) + b.r; vec3 rgb = vec3(0);
    if(sum > 1e-5) for(int i=0;i<${BANDS};i++){
      float k = (dot(a,uKa[i]) + b.r*uKb[i])/sum; rgb += (1.+k-sqrt(k*k+2.*k))*uBand[i]; }
    o = vec4(clamp(rgb,0.,1.), b.g);
  }`;

// ---- the scene ------------------------------------------------------------
const SCENE = HEAD + `
  uniform sampler2D uPaint, uLabel; uniform vec2 uCenter;
  uniform float uScale, uTime, uLevel, uBowlX, uRail, uStir, uPaddleOn;
  uniform vec3 uEye, uAim, uPig[5]; uniform vec4 uStream[5]; uniform float uPress[5];
  uniform vec3 uTipP, uTipD, uTipW;
  out vec4 o;
  const float H=${f(HEIGHT)}, RI=${f(INNER)}, FL=${f(FLOOR)};
  const vec3 NAVY = vec3(.012,.03,.085), ENAMEL = vec3(.80,.80,.77), PAGE = vec3(.745,.775,.795);
  vec3 LK; float T; vec3 N; int ID;
  void hit(float t, vec3 n, int id){ if(t > .001 && t < T){ T=t; N=n; ID=id; } }

  vec3 studio(vec3 d){
    vec3 c = mix(vec3(.42,.43,.45), vec3(.86,.88,.90), smoothstep(-.3,.9,d.y));
    vec3 u = normalize(cross(vec3(0,1,0),LK)), v = cross(LK,u); float z = dot(d,LK);
    if(z > 0.){ vec2 q = vec2(dot(d,u),dot(d,v))/z; vec2 e = 1.-smoothstep(vec2(.30,.40),vec2(.36,.46),abs(q));
      float bars = smoothstep(.012,.03,abs(q.x))*smoothstep(.012,.03,abs(q.y+.06)); c += vec3(2.6,2.5,2.3)*e.x*e.y*mix(.35,1.,bars); }
    float a = d.x*.82+d.z*.2; c += vec3(.35,.38,.42)*smoothstep(.72,.8,a)*smoothstep(-.1,.3,d.y);
    return c;
  }
  float fres(vec3 n, vec3 v, float f0){ return f0 + (1.-f0)*pow(clamp(1.-dot(n,v),0.,1.),5.); }

  // is point p (inside the bowl) reached by the key light, or is it behind the rim?
  float sunInside(vec3 p){ vec2 q = p.xz + LK.xz/LK.y*(H-p.y); float k = .02 + .12*(H-p.y); return 1. - smoothstep(RI-k, RI+k, length(q)); }
  float paddleShade(vec3 p){
    if(uPaddleOn < .5) return 1.;
    vec3 w = uTipP - p; float b = dot(uTipD,LK), d = dot(uTipD,w), e = dot(LK,w), den = max(1.-b*b,1e-3);
    float s = max((b*e-d)/den, 0.), t = max(e + b*s, 0.); float k = length(w + uTipD*s - LK*t);
    return mix(.62,1.,smoothstep(.04,.13+.05*t,k));
  }
  float height(vec2 p){
    vec4 c = textureLod(uPaint, p*.5+.5, 2.6); float h = smoothstep(.1,.95,c.a)*.045 + dot(c.rgb,vec3(.3,.6,.1))*.010*(1.-uStir*.4);
    for(int i=0;i<5;i++) if(uStream[i].w > 0.){ float r = length(p - vec2(float(i-2)*.29, -.1)/RI);
      h += uStream[i].w*(.05*exp(-r*r/.006) + .0035*sin(r*62.-uTime*16.)*exp(-r*7.)); }
    if(uPaddleOn > .5 && uStir > 0.){ float r = length(p - uTipP.xz/RI);
      h += uStir*(.02*exp(-r*r/.02) + .004*sin(r*40.-uTime*14.)*exp(-r*5.) + .06*dot(p,p)); }
    return h;
  }
  // vertical cone or cylinder, radius ra at height ya to rb at yb
  void cone(vec3 ro, vec3 rd, vec2 c, float ya, float ra, float yb, float rb, int id){
    vec2 q = ro.xz - c; float m = (rb-ra)/(yb-ya), k = ra + m*(ro.y-ya), s = m*rd.y;
    float A = dot(rd.xz,rd.xz)-s*s, B = dot(q,rd.xz)-k*s, C = dot(q,q)-k*k, D = B*B-A*C;
    if(D > 0.){ float t = (-B-sqrt(D))/A, y = ro.y+rd.y*t; if(y > ya && y < yb){ vec2 n = q+rd.xz*t; hit(t, normalize(vec3(n.x, -m*length(n), n.y)), id); } }
    float t = (yb-ro.y)/rd.y; vec2 e = q+rd.xz*t; if(dot(e,e) < rb*rb) hit(t, vec3(0,1,0), id);
  }
  void ball(vec3 ro, vec3 rd, vec3 c, vec3 r, int id){
    vec3 a = (ro-c)/r, b = rd/r; float A = dot(b,b), B = dot(a,b), D = B*B-A*(dot(a,a)-1.);
    if(D > 0.){ float t = (-B-sqrt(D))/A; hit(t, normalize((a+b*t)/r), id); }
  }
  void block(vec3 ro, vec3 rd, vec3 c, mat3 M, vec3 r, int id){
    vec3 a = (ro-c)*M, b = rd*M + 1e-6, m = 1./b, n = m*a, k = abs(m)*r, t1 = -n-k, t2 = -n+k;
    float tn = max(max(t1.x,t1.y),t1.z), tf = min(min(t2.x,t2.y),t2.z);
    if(tn < tf && tf > 0.){ vec3 s = -sign(b)*step(t1.yzx,t1.xyz)*step(t1.zxy,t1.xyz), l = a+b*tn;
      vec3 edge = smoothstep(vec3(1.)-.018/r, vec3(1.), abs(l)/r)*sign(l); hit(tn, M*normalize(s+edge*.6), id); }
  }
  vec3 wood(vec2 p, vec3 base){ float g = sin(p.x*70.+sin(p.y*7.)*1.6)*.5+.5, h = sin(p.x*190.+p.y*3.)*.5+.5; return base*(.86+.14*g)*(.95+.05*h); }

  void main(){
    LK = normalize(vec3(-.5,.95,.38));
    vec2 px = (gl_FragCoord.xy - uCenter)/uScale;
    vec3 F = normalize(uAim-uEye), R = normalize(cross(F,vec3(0,1,0))), Up = cross(R,F);
    vec3 ro = uEye, rd = normalize(uAim + R*px.x + Up*px.y - uEye), V = -rd;
    T = 1e5; ID = -1; N = vec3(0,1,0);
    if(rd.y < 0.) hit(-ro.y/rd.y, vec3(0,1,0), 0);

    // bowl: outer wall, inner wall, floor
    vec3 bo = ro - vec3(uBowlX,0,0); float A = dot(rd.xz,rd.xz), B = dot(bo.xz,rd.xz), C = dot(bo.xz,bo.xz), D = B*B-A*(C-1.);
    if(D > 0.){ float t = (-B-sqrt(D))/A; vec3 q = bo+rd*t; if(q.y > 0. && q.y < H) hit(t, vec3(q.x,0,q.z), 1); }
    D = B*B-A*(C-RI*RI);
    if(D > 0.){ float t = (-B+sqrt(D))/A; vec3 q = bo+rd*t; if(q.y > FL && q.y < H) hit(t, -vec3(q.x,0,q.z)/RI, 2); }
    { float t = (FL-bo.y)/rd.y; vec3 q = bo+rd*t; if(dot(q.xz,q.xz) < RI*RI) hit(t, vec3(0,1,0), 3); }
    { // rolled rim: a short march through the thin slab that holds it
      const float W = .04; float ta = (H+W-bo.y)/rd.y, tb = (H-W-bo.y)/rd.y, t = min(ta,tb), te = max(ta,tb);
      for(int i=0;i<28;i++){ vec3 q = bo+rd*t; float l = length(q.xz); vec2 e = vec2(l-.982, q.y-H); float d = length(e)-.038;
        if(d < .0006){ hit(t, normalize(vec3(q.x/l*e.x, e.y, q.z/l*e.x)), 5); break; }
        t += d; if(t > te+.02) break; }
    }
    // rail, squeeze bulbs, nozzles
    if(uRail < .99){
      vec3 rr = ro - vec3(0, uRail*1.2, -uRail*5.);
      block(rr, rd, vec3(0,1.74,-.1), mat3(1.), vec3(.80,.045,.125), 6);
      for(int i=0;i<5;i++){ float x = float(i-2)*.29, s = uPress[i]; vec2 c = vec2(x,-.1);
        ball(rr, rd, vec3(x,1.90-.03*s,-.1), vec3(.104+.016*s,.145-.035*s,.104+.016*s), 10+i);
        cone(rr, rd, c, 1.60, .056, 1.70, .062, 7);
        cone(rr, rd, c, ${f(TIP_Y)}, .020, 1.60, .046, 20+i); }
    }
    for(int i=0;i<5;i++) if(uStream[i].z > 0.){ vec2 c = vec2(float(i-2)*.29,-.1); float r = uStream[i].z, a = uStream[i].x, b = uStream[i].y;
      if(b-a > .002) cone(ro, rd, c, a, r, b, r*.8, 30+i);
      if(a > uLevel+.03) ball(ro, rd, vec3(c.x,a,c.y), vec3(r*1.25,r*1.7,r*1.25), 30+i); }
    mat3 PM = mat3(uTipW, uTipD, cross(uTipW,uTipD));
    if(uPaddleOn > .5) block(ro, rd, uTipP+uTipD*.95, PM, vec3(.075,.95,.016), 8);

    // paint surface, blended over whatever is below it
    float tp = (uLevel-bo.y)/rd.y; vec3 pp = bo+rd*tp; float cover = 0.;
    if(tp > 0. && tp < T && dot(pp.xz,pp.xz) < RI*RI) cover = smoothstep(.35,.65,texture(uPaint, pp.xz/RI*.5+.5).a);

    vec3 P = ro+rd*T, Q = P-vec3(uBowlX,0,0), col = PAGE, Rf = reflect(rd,N); float key = max(dot(N,LK),0.);
    if(ID == 0){
      vec2 L = -LK.xz/LK.y*H; float h = clamp(dot(Q.xz,L)/dot(L,L),0.,1.), d = length(Q.xz-L*h)-1.;
      float sh = (1.-smoothstep(-.16,.42*h+.10,d))*.34, ao = exp(-max(length(Q.xz)-1.,0.)*7.)*.42;
      col = PAGE*(1.-sh)*(1.-ao);
    } else if(ID == 1){
      col = ENAMEL*(.50+.52*key)*(.80+.20*smoothstep(0.,.35,Q.y));
      vec2 uv = vec2(atan(N.x,N.z)/1.74+.5, (Q.y-.04)/.55);
      if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.) col = mix(col, NAVY*1.6, textureLod(uLabel, uv, max(0., log2(611./(uScale*sqrt(1.-F.y*F.y)))-.4)).a*.94);
      col = mix(NAVY, col, smoothstep(.030,.036,Q.y)); col += studio(Rf)*fres(N,V,.045)*.85;
    } else if(ID == 2 || ID == 3){
      float lit = sunInside(Q)*paddleShade(Q), ao = ID==2 ? mix(.62,1.,smoothstep(uLevel-.05,H,Q.y)) : .66+.2*(1.-smoothstep(.4,RI,length(Q.xz)));
      col = ENAMEL*(.50*ao + .50*lit*max(key,.12));
      if(ID==2){ vec4 c = textureLod(uPaint, Q.xz/RI*.45+.5, 5.); col = mix(col, col*c.rgb*1.5, .38*c.a*exp(-max(Q.y-uLevel,0.)*4.5)); }
      col += studio(Rf)*fres(N,V,.04)*.30;
    } else if(ID == 5){ col = NAVY*(.6+.9*key) + studio(Rf)*fres(N,V,.06)*.9;
    } else if(ID == 6){ float s = 1.;
      for(int i=0;i<5;i++){ vec2 d = P.xz-vec2(float(i-2)*.29,-.1-uRail*5.); s *= 1.-.45*exp(-dot(d,d)/.012)*step(.5,N.y); }
      col = wood(P.yx+P.zz, vec3(.50,.30,.155))*s*(.50+.62*key) + studio(Rf)*fres(N,V,.03)*.16;
    } else if(ID == 7){ col = vec3(.83,.60,.30)*studio(Rf)*.85;
    } else if(ID == 8){ vec3 l = (P-uTipP)*PM; vec4 c = textureLod(uPaint, uTipP.xz/RI*.5+.5, 4.);
      col = mix(wood(l.xy, vec3(.66,.46,.27)), c.rgb, (1.-smoothstep(.27,.30,l.y+.02*sin(l.x*60.)))*c.a)*(.48+.60*key);
    } else if(ID >= 30){ col = uPig[ID-30]*(.55+.55*key) + studio(Rf)*fres(N,V,.05)*.7;
    } else if(ID >= 20){ col = mix(vec3(.80), uPig[ID-20], .72)*(.45+.45*key) + studio(Rf)*fres(N,V,.07)*.6;
    } else if(ID >= 10){ col = uPig[ID-10]*(.46+.60*key) + studio(Rf)*fres(N,V,.05)*.8; }

    if(cover > 0.){
      vec2 u = pp.xz/RI; const float e = .012; float h = height(u);
      vec3 n = normalize(vec3(-(height(u+vec2(e,0))-h)/e, 1., -(height(u+vec2(0,e))-h)/e));
      vec3 c = texture(uPaint, u*.5+.5).rgb; float lit = sunInside(pp)*paddleShade(pp), edge = 1.-.2*smoothstep(.90,1.,length(u));
      vec3 s = c*edge*(.60 + .46*mix(.35,1.,lit)*max(dot(n,LK),0.)), r = reflect(rd,n);
      s += studio(r)*fres(n,V,.035)*mix(.45,1.,lit)*.75;
      col = mix(col, s, cover);
    }
    o = vec4(pow(clamp(col,0.,1.), vec3(1./2.2)), 1.);
  }`;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

export default class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.events = {};
    this.reduced = false;
    this.rect = { left: 0, top: 0, width: 300, height: 300 };
    this.camera = 0; this.cameraGoal = 0;
    this.bowlX = 0; this.mixing = null; this.paddle = null;
    this.pours = PAINTS.map(() => ({ on: false, held: 0, amount: 0, queued: 0, flow: 0, minimum: 0, head: TIP_Y, tail: TIP_Y, landed: false, press: 0 }));
    this.quality = 1; this.slow = 0; this.wakeUntil = 0; this.spreadLeft = 0;
    this.level = FLOOR + 0.012;
    try { this.setup(); } catch (err) { console.warn('3D view unavailable:', err.message); this.gl = null; }
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
  }
  onLost = (e) => { e.preventDefault(); this.gl = null; };
  onRestored = () => {
    try { this.setup(); this.repaint(); this.wake(); } catch (err) { console.warn('3D view unavailable:', err.message); this.gl = null; }
  };
  dispose() {
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.gl = null;
  }

  get total() { return this.pours.reduce((a, p) => a + p.amount, 0); }
  get amounts() { return this.pours.map((p) => p.amount); }
  get fill() { return this.total / CAPACITY; }
  get settled() { return this.pours.every((p) => !p.on && p.flow <= 0 && p.queued <= 0 && p.minimum <= 0); }
  wake(ms = 600) { this.wakeUntil = Math.max(this.wakeUntil, performance.now() + ms); }
  emit(name, ...args) { if (this.events[name]) this.events[name](...args); }

  // ---- WebGL plumbing ----
  setup() {
    const gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 not supported');
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('float targets not supported');
    this.gl = gl;
    const compile = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader failed');
      return s;
    };
    const program = (src) => {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, QUAD)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, src)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link failed');
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
      return { p, u };
    };
    this.prog = { splat: program(SPLAT), spread: program(SPREAD), stir: program(STIR), tint: program(TINT), scene: program(SCENE) };
    gl.bindVertexArray(gl.createVertexArray());

    const texture = (mips) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, SIZE, SIZE, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const target = (...textures) => {
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
      gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer incomplete');
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      return { fb, textures };
    };
    this.sim = [target(texture(), texture()), target(texture(), texture())];
    this.tint = target(texture(true));
    this.tintStale = true;

    const { p, u } = this.prog.tint; gl.useProgram(p);
    gl.uniform4fv(u.uKa, perBand((b) => [KS[0][b], KS[1][b], KS[2][b], KS[3][b]]));
    gl.uniform1fv(u.uKb, perBand((b) => [KS[4][b]]));
    gl.uniform3fv(u.uBand, BAND_RGB.flat());
    this.label = gl.createTexture(); this.drawLabel();
    if (document.fonts) document.fonts.load('700 20px "Bricolage Grotesque"').then(() => { if (this.gl) { this.drawLabel(); this.wake(); } }, () => {});
  }

  drawLabel() {
    const gl = this.gl, c = document.createElement('canvas'); c.width = 1024; c.height = 336;
    const x = c.getContext('2d'); x.textAlign = 'center'; x.fillStyle = '#000';
    x.font = '700 138px "Bricolage Grotesque", "Trebuchet MS", sans-serif'; x.fillText('ColorMixer', 512, 190);
    x.font = '500 36px "Bricolage Grotesque", "Trebuchet MS", sans-serif'; x.fillText('60 ml mixing bowl', 512, 254);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.label);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  simulate(name, set) {
    const gl = this.gl; if (!gl) return;
    const { p, u } = this.prog[name], [from, to] = this.sim;
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb); gl.viewport(0, 0, SIZE, SIZE);
    from.textures.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.uniform1i(u.uA, 0); gl.uniform1i(u.uB, 1);
    if (set) set(gl, u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.sim.reverse(); this.tintStale = true;
  }

  splat(i, ml) {
    const [x, z] = spotOf(i), wobble = performance.now() / 260;
    this.simulate('splat', (gl, u) => {
      gl.uniform2f(u.uSpot, (x + Math.cos(wobble) * 0.014) / INNER, (z + Math.sin(wobble) * 0.014) / INNER);
      gl.uniform1f(u.uArea, ml * AREA_PER_ML);
      gl.uniform4f(u.uInkA, +(i === 0), +(i === 1), +(i === 2), +(i === 3)); gl.uniform1f(u.uInkB, +(i === 4));
    });
    if (this.total > 7) this.spreadLeft = 160;
  }

  clearPaint() {
    const gl = this.gl; if (!gl) return;
    gl.clearColor(0, 0, 0, 0);
    for (const s of this.sim) { gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb); gl.clear(gl.COLOR_BUFFER_BIT); }
    this.tintStale = true;
  }

  /** Fill the bowl with one uniform mix (after a lost context, or when restoring a finished day). */
  repaint(amounts = this.amounts) {
    const t = amounts.reduce((a, b) => a + b, 0); if (t <= 0) return;
    const [r, y, b, w, k] = amounts.map((v) => v / t);
    this.simulate('splat', (gl, u) => {
      gl.uniform2f(u.uSpot, 0, 0); gl.uniform1f(u.uArea, 9); gl.uniform4f(u.uInkA, r, y, b, w); gl.uniform1f(u.uInkB, k);
    });
  }

  // ---- pouring ----
  press(i) {
    const p = this.pours[i]; if (p.on || this.mixing) return false;
    if (this.total >= CAPACITY - 0.01) { this.emit('full'); return false; }
    if (p.flow <= 0) { p.head = TIP_Y; p.landed = false; }
    p.on = true; p.held = 0; p.minimum = TAP; p.tail = TIP_Y; this.wake();
    return true;
  }
  release(i) { this.pours[i].on = false; }

  stepPours(dt) {
    this.pours.forEach((p, i) => {
      const press = p.on ? 1 : 0;
      if (Math.abs(p.press - press) > 0.004) { p.press += (press - p.press) * Math.min(1, dt * 18); this.wake(); } else p.press = press;
      const running = p.on || p.minimum > 0;
      if (running) {
        p.held += dt;
        const rate = lerp(RATE_MIN, RATE_MAX, smooth(p.held / 1.8));
        const ml = Math.min(p.on ? rate * dt : Math.min(p.minimum, RATE_MIN * 2 * dt), CAPACITY - this.total);
        p.minimum = p.minimum - ml > 1e-6 ? p.minimum - ml : 0; p.amount += ml; p.queued += ml;
        p.flow = 0.016 + 0.026 * (rate - RATE_MIN) / (RATE_MAX - RATE_MIN);
        if (this.total >= CAPACITY - 0.001) { p.on = false; p.minimum = 0; this.emit('full'); }
      }
      if (p.flow > 0) {
        this.wake();
        if (p.landed) p.head = this.level;
        else {
          p.head -= dt * (2.2 + (TIP_Y - p.head) * 5);
          if (p.head <= this.level) { p.head = this.level; p.landed = true; this.emit('land', i); }
        }
        if (!running) p.tail -= dt * (2.2 + (TIP_Y - p.tail) * 5);
        if (p.landed && p.queued * AREA_PER_ML > 0.0006) {
          const part = running ? p.queued : Math.min(p.queued, Math.max(0.05, p.queued * dt * 14));
          this.splat(i, part); p.queued -= part;
        }
        if (!running && p.tail <= p.head) { if (p.queued > 0) this.splat(i, p.queued); p.queued = 0; p.flow = 0; }
      }
    });
    const inBowl = this.total - this.pours.reduce((a, p) => a + p.queued, 0);
    this.level += (FLOOR + 0.012 + inBowl / CAPACITY * RISE - this.level) * Math.min(1, dt * 9);
    if (this.spreadLeft > 0) { this.spreadLeft--; this.simulate('spread'); this.wake(); }
  }

  // ---- mixing ----
  startMix() {
    const total = this.total;
    this.mean = this.amounts.map((a) => a / total);
    this.cameraGoal = 1;
    return new Promise((done) => { this.mixing = { t: 0, length: this.reduced ? 1.5 : 5.2, angle: -0.6, done, last: null, final: false }; });
  }

  blendAll(blend) {
    this.simulate('stir', (gl, u) => {
      gl.uniform1f(u.uDt, 0); gl.uniform1f(u.uBlend, blend);
      gl.uniform4f(u.uMeanA, ...this.mean.slice(0, 4)); gl.uniform1f(u.uMeanB, this.mean[4]);
    });
  }

  stepMix(dt) {
    const m = this.mixing; if (!m) return;
    this.wake();
    m.t += dt;
    const lead = this.reduced ? 0.2 : 0.8, t = (m.t - lead) / m.length;
    const speed = 7.4 * smooth(t / 0.22) * (1 - smooth((t - 0.82) / 0.18) * 0.9);
    const steps = Math.max(1, Math.min(5, Math.ceil(dt * 70))), h = dt / steps;
    for (let s = 0; s < steps; s++) {
      m.angle += speed * h;
      const radius = 0.47 + 0.27 * Math.sin(m.angle * 0.37 + 0.5);
      const x = Math.cos(m.angle) * radius, z = Math.sin(m.angle) * radius;
      const vx = m.last ? (x - m.last[0]) / h : 0, vz = m.last ? (z - m.last[1]) / h : 0;
      m.last = [x, z];
      if (t > 0 && t < 1) {
        const rate = (0.12 + 11 * smooth((t - 0.35) / 0.6) ** 2) * (this.reduced ? 4 : 1);
        this.simulate('stir', (gl, u) => {
          gl.uniform2f(u.uPaddle, x, z); gl.uniform2f(u.uVel, vx, vz); gl.uniform1f(u.uDt, h);
          gl.uniform1f(u.uSpin, speed * 0.28); gl.uniform1f(u.uBlend, 1 - Math.exp(-h * rate));
          gl.uniform4f(u.uMeanA, ...this.mean.slice(0, 4)); gl.uniform1f(u.uMeanB, this.mean[4]);
        });
      }
    }
    if (t >= 1 && !m.final) { m.final = true; this.blendAll(1); }

    const [x, z] = m.last;
    const drop = smooth(m.t / lead), lift = smooth((t - 1) / (0.5 / m.length));
    const lean = [x * 0.42, 1, z * 0.42 + 0.22], n = Math.hypot(...lean), d = lean.map((v) => v / n);
    let w = [-Math.sin(m.angle + 1.2), 0, Math.cos(m.angle + 1.2)];
    const k = w[0] * d[0] + w[2] * d[2];
    w = [w[0] - k * d[0], -k * d[1], w[2] - k * d[2]];
    const wn = Math.hypot(...w), up = (1 - drop) * 2.4 + lift * 2.8;
    this.paddle = {
      p: [x * INNER + d[0] * up, Math.max(FLOOR, this.level - 0.12) + d[1] * up, z * INNER + d[2] * up + lift * 1.5],
      d, w: w.map((v) => v / wn), stir: drop * (1 - lift) * clamp01(speed / 7),
    };
    this.emit('stir', clamp01(speed / 7.4) * (1 - lift));
    if (lift >= 1) { this.paddle = null; this.mixing = null; m.done(); }
  }

  // ---- swapping the bowl ----
  async freshBowl() {
    const slide = (from, to, ms, ease) => new Promise((done) => {
      const start = performance.now();
      const go = () => {
        const t = clamp01((performance.now() - start) / ms);
        this.bowlX = lerp(from, to, ease(t)); this.wake();
        if (t < 1) setTimeout(go, 8); else done();
      };
      go();
    });
    const away = Math.max(4, this.canvas.clientWidth / this.unit() * 0.9), ms = this.reduced ? 80 : 420;
    this.cameraGoal = 0;
    await slide(0, away, ms, (t) => t * t * t);
    for (const p of this.pours) Object.assign(p, { on: false, amount: 0, queued: 0, flow: 0, minimum: 0, landed: false });
    this.spreadLeft = 0; this.level = FLOOR + 0.012; this.clearPaint();
    await slide(-away, 0, ms * 1.3, (t) => 1 - (1 - t) ** 3);
  }

  /** Show a finished mix without animating it. */
  restore(amounts) {
    amounts.forEach((a, i) => { this.pours[i].amount = a; });
    this.repaint(amounts); this.level = FLOOR + 0.012 + this.fill * RISE;
    this.camera = this.cameraGoal = 1; this.wake();
  }

  // ---- drawing ----
  unit() { return Math.min(this.rect.width / 2.35, this.rect.height / lerp(2.62, 2.3, this.camera)); }
  layout(rect) { this.rect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height }; this.wake(); }

  frame(dt, rawDt = dt) {
    this.stepPours(dt); this.stepMix(dt);
    const gap = this.cameraGoal - this.camera;
    if (Math.abs(gap) > 0.0005) {
      const move = dt / (this.reduced ? 0.15 : 0.85);
      this.camera += Math.max(-move, Math.min(move, gap)); this.wake();
    }
    if (this.gl && performance.now() < this.wakeUntil) this.draw(rawDt);
  }

  draw(dt) {
    const gl = this.gl, cv = this.canvas;
    // keep it smooth on slower graphics chips by rendering fewer pixels
    if (dt > 0.04) this.slow++; else this.slow = Math.max(0, this.slow - 0.5);
    if (this.slow > 12 && this.quality > 0.45) { this.quality *= 0.8; this.slow = 0; }
    const dpr = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1)) * this.quality;
    const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }

    if (this.tintStale) {
      const { p, u } = this.prog.tint;
      gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, this.tint.fb); gl.viewport(0, 0, SIZE, SIZE);
      this.sim[0].textures.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
      gl.uniform1i(u.uA, 0); gl.uniform1i(u.uB, 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tint.textures[0]); gl.generateMipmap(gl.TEXTURE_2D);
      this.tintStale = false;
    }

    const { p, u } = this.prog.scene;
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tint.textures[0]); gl.uniform1i(u.uPaint, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.label); gl.uniform1i(u.uLabel, 1);
    const k = smooth(this.camera), tilt = lerp(45, 72, k) * Math.PI / 180, dist = 7;
    const aim = [0, lerp(0.80, 0.34, k), lerp(-0.02, 0.04, k)];
    gl.uniform3f(u.uEye, aim[0], aim[1] + Math.sin(tilt) * dist, aim[2] + Math.cos(tilt) * dist);
    gl.uniform3f(u.uAim, ...aim);
    gl.uniform2f(u.uCenter, (this.rect.left + this.rect.width / 2) * dpr, h - (this.rect.top + this.rect.height / 2) * dpr);
    gl.uniform1f(u.uScale, this.unit() * dpr);
    gl.uniform1f(u.uTime, (performance.now() / 1000) % 1000);
    gl.uniform1f(u.uLevel, this.level); gl.uniform1f(u.uBowlX, this.bowlX); gl.uniform1f(u.uRail, k);
    gl.uniform3fv(u.uPig, PIGMENT_RGB);
    gl.uniform1fv(u.uPress, this.pours.map((q) => q.press));
    gl.uniform4fv(u.uStream, this.pours.flatMap((q) => (q.flow > 0 ? [q.head, q.tail, q.flow, q.landed ? clamp01(q.flow / 0.03) : 0] : [0, 0, 0, 0])));
    const pd = this.paddle || { p: [0, 9, 0], d: [0, 1, 0], w: [1, 0, 0], stir: 0 };
    gl.uniform1f(u.uPaddleOn, this.paddle ? 1 : 0); gl.uniform1f(u.uStir, pd.stir);
    gl.uniform3f(u.uTipP, ...pd.p); gl.uniform3f(u.uTipD, ...pd.d); gl.uniform3f(u.uTipW, ...pd.w);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
