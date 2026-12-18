// Motion-only WebGL2 compositor. Reference frames and releases use raster.js.
// Project, cull and depth-bin the same ellipses on CPU. A pair of offscreen
// targets lets the water refract a mirror pass before drawing the main port.
import { N, camera, clamp } from './space.js';
import { sample } from './motion.js';
import { projectSplats } from './raster.js';

const screen = `#version 300 es
precision highp float;
out vec2 uv;
void main() {
  vec2 t=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  uv=t;
  gl_Position=vec4(t*2.-1.,0.,1.);
}`;

const globals = `#version 300 es
precision highp float;
uniform vec2 viewport;
uniform sampler2D base,lights;
uniform float horizon, focal, phase, exposure, glow;
uniform vec3 fw,side,up;
uniform bool plain;
in vec2 uv;
layout(location=0) out vec4 rgb;
layout(location=1) out vec4 emit;
float hash2(vec2 p){
 vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
 a+=dot(a,a.yzx+33.33);
 return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash2(i),hash2(i+vec2(1.,0.)),f.x),
            mix(hash2(i+vec2(0.,1.)),hash2(i+1.),f.x),f.y)-.5;
}
`;
const dome =
  globals +
  `
void main(){
 vec2 q=(uv-.5)*viewport/focal;
 emit=vec4(0.,0.,0.,1.);
 if(plain){
   float m=1.-min(1.,dot(q,q)*1.7);
   rgb=vec4((vec3(11.,14.,27.)+vec3(13.,16.,20.)*m)/510.,1.);return;
 }
 vec3 r=fw+side*q.x+up*q.y;
 float y=abs(r.y);
 float s=r.x-.12*r.z;
 vec2 g=vec2(s+.32,y+.07);
 float fog=.51*noise(g*vec2(3.,5.))+.31*noise(g*vec2(6.,11.))+.17*noise(g*vec2(18.,24.))+.09*noise(g*vec2(44.,73.));
 float k=clamp((.39-y)*2.57,0.,1.);
 float dust=clamp(.44+1.99*fog+y*.62,0.,1.)*clamp(.87-abs(y-.18+.33*s-.064*sin(s*16.))*5.+fog*.72,0.,1.);
 vec3 c=vec3(12.,15.,54.)+vec3(46.,20.,60.)*k*k+vec3(99.,44.,47.)/(1.+118.*y*y)+vec3(69.,20.,100.)*dust+vec3(21.,29.,68.)*fog;
 float star=hash2(floor(gl_FragCoord.xy));
 if(star>.996&&r.y>0.)c+=vec3(190.,197.,230.)*(star-.996)*250.;
 if(r.z<0.){
   vec2 a=vec2(r.x-.317+r.z*.012,y-.169);
   float d=dot(a,a);
   c+=vec3(106.,50.,32.)/(1.+d*68.);
   vec2 ring=mat2(.902,.432,-.432,.902)*a;
   float rad=length(ring*vec2(1.,4.69));
   if(d<.00794){
     c=vec3(255.,103.,142.)+vec3(0.,143.,75.)*(.5+5.4*a.y)+21.*noise(a*vec2(41.,68.))+27.*noise(a*vec2(30.,9.));
   }
   if(rad<.178&&rad>.119&&(d>.00794||ring.y<0.)){
     c+=vec3(108.,81.,57.)*(.31+.35*cos(433.*rad)+.30*cos(rad*911.));
   }
 }
 rgb=vec4(c/510.,1.);
}`;
const water =
  globals +
  `
void main(){
 float v=1.-uv.y/max(.00001,horizon);
 float z=v*v;
 vec2 p=vec2(uv.x*viewport.x/viewport.y*12.,(1.-uv.y)*312.);
 vec2 a=vec2(sin(phase),cos(phase));
 float n=noise(p+a*vec2(1.,.19))+.42*noise(p*vec2(7.,3.)+vec2(-a.y,a.x));
 float h=noise(vec2(5.+a.x,p.y))*.72;
 float r=sin(p.y*2.3+2.*phase)*.7+h+n*2.55;
 vec2 t=uv+vec2(r*(.003+.019*z)*viewport.y/viewport.x,-n*(.018+.14*z)-h*4./viewport.y);
 t.y=min(horizon,t.y);
 vec3 c=texture(base,t).rgb;
 float m=.43+.17*n-.16*z;
 rgb=vec4(mix(texture(base,uv).rgb,c*vec3(m,m,m+.084)+(vec3(5.,10.,26.)+vec3(45.,123.,195.)*max(0.,n-.278)*min(1.,v*3.2))/510.,smoothstep(.014,.272,v)),1.);
 emit=vec4(texture(lights,t).rgb*vec3(.56,.51,.59),1.);
}`;
const post = `#version 300 es
precision highp float;
uniform sampler2D base,lights;
uniform float exposure,glow,spread;
uniform bool local;
in vec2 uv;
out vec4 fragColor;
void main(){
 vec2 p=uv-.5;
 vec3 b=texture(base,uv).rgb;
 if(glow>0.)b+=glow*(textureLod(lights,uv,spread).rgb*.96+textureLod(lights,uv,spread+1.97).rgb*1.27+texture(lights,uv).rgb*.31);
 float r=dot(p,p);
 b*=510.*exposure*(local?1.:1.053-.88*r*r);
 if(!local)b=min(b,202.)+53.*(1.-exp(-max(b-202.,0.)/53.));
 fragColor=vec4(b/255.,1.);
}`;
const ellipse = `#version 300 es
precision highp float;
layout(location=0) in vec4 bounds;
layout(location=1) in vec4 conic;
layout(location=2) in vec4 tone;
uniform vec2 viewport;
out vec2 pixel;
flat out vec4 shape;
flat out vec4 color;
void main(){
  vec2 t=vec2(gl_VertexID&1,(gl_VertexID>>1)&1)*2.-1.;
  pixel=t*bounds.zw;
  vec2 pos=(bounds.xy+pixel+vec2(.5))/viewport;
  gl_Position=vec4((pos*2.-1.)*vec2(1.,-1.),0.,1.);
  shape=conic;color=tone;
}`;
const paint = `#version 300 es
precision highp float;
in vec2 pixel;
flat in vec4 shape;
flat in vec4 color;
layout(location=0) out vec4 rgb;
layout(location=1) out vec4 emit;
void main(){
 float d=dot(shape.xyz,pixel.xyx*pixel.xyy);
 if(d>1024.)discard;
 float a=shape.w*exp(-4.5/1024.*d);
 rgb=vec4(color.rgb,a);
 emit=vec4(color.rgb*color.w,a);
}`;

export function createPreview() {
  const page = new OffscreenCanvas(64, 64);
  const gl = page.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) throw Error('WebGL2 不可用');
  function program(vert, frag) {
    const p = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const sky = program(screen, dome),
    river = program(screen, water),
    finish = program(screen, post),
    splat = program(ellipse, paint);
  const quad = gl.createVertexArray();
  const vbo = gl.createBuffer();
  gl.bindVertexArray(quad);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.bindVertexArray(null);
  let buf = new Float32Array(0),
    scene = null,
    reflected = null;
  function buffer(w, h) {
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    const tex = [0, 1].map((i) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      return t;
    });
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('WebGL 帧缓冲区不可用');
    return { frame, tex };
  }
  function dispose(o) {
    if (o) {
      for (const t of o.tex) gl.deleteTexture(t);
      gl.deleteFramebuffer(o.frame);
    }
  }
  return function render(cloud, options) {
    if (gl.isContextLost()) throw Error('WebGL 上下文丢失');
    const { width: w, height: h, time, pose, method, brightness, glow, tint } = options;
    if (page.width !== w || page.height !== h || !scene) {
      dispose(scene);
      dispose(reflected);
      page.width = w;
      page.height = h;
      scene = buffer(w, h);
      reflected = buffer(w, h);
    }
    gl.viewport(0, 0, w, h);
    const cam = camera(pose, w, h);
    const { radius, f, forward, up, right } = cam;
    const line = clamp(Math.round(h * 0.5 + (f * forward[1]) / up[1]), 0, h);
    const hasWater = !cloud.local && method === 'splat' && line < h && cam.eye[1] > 0.02;
    const hasGlow = !cloud.local && method === 'splat' && glow > 0;
    const pos = sample(cloud, time);
    function use(p) {
      gl.useProgram(p);
      gl.uniform2f(gl.getUniformLocation(p, 'viewport'), w, h);
    }
    function image(p, source) {
      for (let i = 0; i < 2; i++) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, source.tex[i]);
        gl.uniform1i(gl.getUniformLocation(p, i ? 'lights' : 'base'), i);
      }
    }
    function draw(mirror) {
      const work = projectSplats(
        cloud,
        pos,
        cam,
        mirror ? { ...options, mirror, waterRow: line } : options
      );
      const { head, next, splats: v, count } = work;
      if (work.area > 100e6) throw Error('预览负荷过高');
      if (buf.length < count * 12) buf = new Float32Array(cloud.n * 12);
      const p = cloud.p;
      let k = 0;
      for (let b = head.length - 1; b >= 0; b--)
        for (let idx = head[b]; idx >= 0; idx = next[idx]) {
          const j = idx * 9,
            u = idx * N;
          const d = v[j + 8] / radius;
          const haze = cloud.local ? 0 : clamp((d - 1.04) * 0.74, 0, 0.67);
          buf[k++] = v[j];
          buf[k++] = v[j + 1];
          buf[k++] = v[j + 5];
          buf[k++] = v[j + 6];
          buf[k++] = v[j + 2];
          buf[k++] = v[j + 3];
          buf[k++] = v[j + 4];
          buf[k++] = v[j + 7];
          let R = p[u + 9],
            G = p[u + 10],
            B = p[u + 11];
          R += (103 - R) * haze;
          G += (53 - G) * haze;
          B += (163 - B) * haze;
          if (method === 'depth') {
            const t = clamp((1.75 - d) * 0.72);
            R = 218 * t;
            G = 227 * t;
            B = 132 + 103 * t;
          }
          if (tint?.[idx]) {
            R = 255;
            G = 42;
            B = 156;
          }
          buf[k++] = R / 510;
          buf[k++] = G / 510;
          buf[k++] = B / 510;
          buf[k++] = tint?.[idx] ? 0.3 : p[u + 16] * (1 - haze);
        }
      if (!count) return 0;
      use(splat);
      gl.bindVertexArray(quad);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, buf.subarray(0, k), gl.STREAM_DRAW);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
      return count;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.frame);
    use(sky);
    gl.uniform1i(gl.getUniformLocation(sky, 'plain'), cloud.local || method === 'depth' ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(sky, 'focal'), f);
    for (const [name, a] of [
      ['fw', forward],
      ['up', up],
      ['side', right],
    ])
      gl.uniform3fv(gl.getUniformLocation(sky, name), a);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (hasWater) {
      // Render a second sky into the mirror target. Only the water rows are used.
      gl.bindFramebuffer(gl.FRAMEBUFFER, reflected.frame);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, w, h - line);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      draw(true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.frame);
      use(river);
      image(river, reflected);
      gl.uniform1f(gl.getUniformLocation(river, 'horizon'), (h - line) / h);
      gl.uniform1f(gl.getUniformLocation(river, 'phase'), time * Math.PI * 2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
    }
    const visible = draw(false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    use(finish);
    image(finish, scene);
    if (hasGlow) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    gl.uniform1i(gl.getUniformLocation(finish, 'local'), cloud.local ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(finish, 'spread'), Math.log2(Math.max(2, h * 0.012)));
    gl.uniform1f(gl.getUniformLocation(finish, 'exposure'), brightness);
    gl.uniform1f(gl.getUniformLocation(finish, 'glow'), hasGlow ? glow : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.getError() !== gl.NO_ERROR) throw Error('GPU 预览失败');
    return { width: w, height: h, visible, bitmap: page.transferToImageBitmap() };
  };
}
