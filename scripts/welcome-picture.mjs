// Makes the welcome film's one picture (public/welcome/*.webp): SOCIA's own
// mark photographed in motion, as a long exposure. Drawn once here, so the
// film itself only shows a still.
//   node scripts/welcome-picture.mjs      (needs Chrome and ffmpeg)
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const mark = `data:image/png;base64,${readFileSync("public/brand/socia-mark.png").toString("base64")}`;
const FRAG = `#version 300 es
precision highp float;
out vec4 o;uniform vec2 uRes;uniform vec4 uMark;uniform sampler2D uTex;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec4 mark(vec2 q,float lod){
  vec2 uv=vec2(q.x,-q.y)+vec2(.5176,.4805);
  vec2 e=step(vec2(.13),uv)*step(uv,vec2(.87));
  vec3 c=textureLod(uTex,uv,lod).rgb;
  float k=smoothstep(.08,.4,c.b-c.r*.5)*e.x*e.y;
  return vec4(c*k,k);
}
// a lamp dragged across the frame: a thin line along the same movement
float trail(vec2 p,vec2 a,float ang,float len,float w){
  vec2 d=p-a;float cs=cos(ang),sn=sin(ang);d=vec2(cs*d.x+sn*d.y,-sn*d.x+cs*d.y);
  d.y+=d.x*d.x*.12;
  return exp(-d.y*d.y/(w*w))*smoothstep(0.,.25*len,d.x)*smoothstep(len,.35*len,d.x);
}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*uRes)/uRes.y;
  float asp=uRes.x/uRes.y;
  // the room: dark above, a lit floor below and to the right
  vec2 f=(p-vec2(.22*asp,-.2))/vec2(.62*max(asp,.8),.62);
  float lit=exp(-dot(f,f)*1.5);
  vec3 col=mix(vec3(.012,.016,.03),vec3(.2,.36,.6),lit);
  // the mark, moving while the shutter is open
  vec4 sum=vec4(0.);float ws=0.;
  const int N=420;
  for(int i=0;i<N;i++){
    float s=(float(i)+hash(gl_FragCoord.xy))/float(N);
    float t=pow(s,1.6);
    vec2 c=uMark.xy+vec2(.46*t,-.30*t+.10*t*t)*uMark.w;
    float a=-.12-t*.42*uMark.w;float sc=uMark.z*(1.+t*.12);
    vec2 q=p-c;q=vec2(cos(a)*q.x+sin(a)*q.y,-sin(a)*q.x+cos(a)*q.y)/sc;
    float w=mix(1.7,.35,s);
    vec4 m=mark(q,2.2+t*2.2);
    vec3 tint=mix(vec3(.8,.85,1.05),vec3(1.5,1.35,1.1),t);
    sum+=vec4(m.rgb*tint,m.a)*w;ws+=w;
  }
  sum/=ws;
  col=mix(col,col*.35,min(sum.a*1.1,1.));
  col+=sum.rgb*1.75;
  float tr=trail(p,uMark.xy+vec2(.02,.42),-.72,1.15,.006)*.36+trail(p,uMark.xy+vec2(.22,.5),-.72,1.05,.0035)*.2;
  col+=vec3(.72,.84,1.)*tr;
  // the lens
  vec2 v=p/vec2(asp,1.);col*=1.-smoothstep(.28,.85,length(v))*.75;
  col=1.-exp(-col*1.5);
  col+=(hash(gl_FragCoord.xy*1.7)-.5)*.028;
  o=vec4(clamp(col,0.,1.),1.);
}`;

const shots = [
  // x, y, size of the mark's picture, length of the movement
  { name: "wide", w: 2400, h: 1350, mark: [-0.16, 0.06, 1.35, 1] },
  { name: "tall", w: 1080, h: 2336, mark: [-0.06, 0.05, 0.92, 0.75] },
];

mkdirSync("public/welcome", { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
for (const s of shots) {
  const page = await browser.newPage();
  const png = await page.evaluate(async ({ FRAG, mark, s }) => {
    const c = Object.assign(document.createElement("canvas"), { width: s.w, height: s.h });
    const gl = c.getContext("webgl2", { preserveDrawingBuffer: true });
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"], [gl.FRAGMENT_SHADER, FRAG]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const img = new Image();
    img.src = mark;
    await img.decode();
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, s.w, s.h);
    gl.uniform2f(gl.getUniformLocation(prog, "uRes"), s.w, s.h);
    gl.uniform4f(gl.getUniformLocation(prog, "uMark"), ...s.mark);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return c.toDataURL("image/png").split(",")[1];
  }, { FRAG, mark, s });
  const tmp = join(tmpdir(), `welcome-${s.name}.png`);
  writeFileSync(tmp, Buffer.from(png, "base64"));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", tmp, "-c:v", "libwebp", "-quality", "90", `public/welcome/${s.name}.webp`]);
  rmSync(tmp);
  await page.close();
}
await browser.close();
