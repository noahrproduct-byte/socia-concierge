// The light in the welcome film: SOCIA's own mark, photographed with the
// shutter left open. Smeared along a curve it is only moving light; as the
// smear closes it comes into focus as the mark. One WebGL pass over one
// texture (public/brand/socia-mark.png), no library. Transparent where there
// is no light, so it can travel over the open app to the top bar.

export type Light = {
  /** length of the exposure: 0 is the sharp mark */
  smear: number;
  /** softness, in mip levels */
  blur: number;
  gain: number;
  /** half height of the opening in the dark, in screen heights; 1 is fully open */
  open: number;
  angle: number;
  /** height of the mark's 512 px picture, in screen heights */
  scale: number;
  /** centre of the mark from the centre of the screen, in screen heights, y up */
  x: number;
  y: number;
};

const VERT = "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";

const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uRes;uniform float uTime,uSmear,uBlur,uGain,uOpen,uAngle,uScale;uniform vec2 uPos;uniform sampler2D uTex;
const int TAPS=72;
float lod;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 mark(vec2 q){
  // the mark sits a little off the middle of its picture
  vec2 uv=vec2(q.x,-q.y)+vec2(.5176,.4805);
  vec2 e=step(vec2(.12),uv)*step(uv,vec2(.88));
  vec3 c=textureLod(uTex,uv,lod).rgb;
  // its dark tile is left behind: only the blue and the star give light
  float k=smoothstep(.06,.34,c.b-c.r*.55);
  return c*k*e.x*e.y;
}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*uRes)/uRes.y;
  float j=hash(gl_FragCoord.xy+fract(uTime)*61.);
  // never sharper than the pixels it lands on
  lod=max(uBlur,log2(512./(uScale*uRes.y)));
  vec3 acc=vec3(0.);float sum=0.;
  for(int i=0;i<TAPS;i++){
    float s=(float(i)+j)/float(TAPS)-.5;
    float t=s*uSmear;
    float a=uAngle+t*.95;
    vec2 off=vec2(t*1.15,t*.42+sin(t*2.6)*.16);
    float sc=uScale*(1.+t*.5);
    float cs=cos(a),sn=sin(a);
    vec2 q=p-uPos-off;
    q=vec2(cs*q.x+sn*q.y,-sn*q.x+cs*q.y)/sc;
    float w=exp(-s*s*5.);
    // the exposure's two ends: deep cobalt behind, cold white ahead
    vec3 tint=mix(vec3(.62,.8,1.25),vec3(1.5,1.35,1.08),smoothstep(-.4,.5,s));
    acc+=mark(q)*mix(vec3(1.),tint,min(uSmear,1.))*w;sum+=w;
  }
  acc/=sum;
  // the sharp mark keeps its own blue, and flashes to white
  vec3 sharp=mix(acc,vec3(max(acc.r,max(acc.g,acc.b))),clamp((uGain-1.)*.75,0.,1.));
  // long exposures roll off like film
  vec3 c=mix(sharp,1.-exp(-acc*uGain*1.35),smoothstep(0.,.5,uSmear));
  float lum=dot(c,vec3(.25,.5,.25));
  // highlights burn to white as they do on film
  c=mix(c,vec3(1.),smoothstep(.55,1.,lum)*.5*min(uSmear,1.));
  c*=1.-smoothstep(uOpen,uOpen+.12*min(1.,uOpen*3.)+.001,abs(p.y));
  c*=step(.0005,uOpen);
  c+=(hash(gl_FragCoord.xy*1.3+fract(uTime*1.7)*91.)-.5)*.05*min(1.,lum*4.)*min(uSmear*2.,1.);
  c=clamp(c,0.,1.);
  outColor=vec4(c,max(c.r,max(c.g,c.b)));
}`;

/** Draws the light on a canvas. Null when the device has no WebGL 2; the film then shows the still mark. */
export async function createLight(canvas: HTMLCanvasElement): Promise<{ draw: (l: Light, t: number) => void; resize: () => void; coarser: () => void } | null> {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);

  const img = new Image();
  img.src = "/brand/socia-mark.png";
  try {
    await img.decode();
  } catch {
    return null;
  }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(["uRes", "uTime", "uSmear", "uBlur", "uGain", "uOpen", "uAngle", "uScale", "uPos"].map((n) => [n, gl.getUniformLocation(prog, n)]));

  let density = Math.min(window.devicePixelRatio || 1, 1.5);
  const resize = () => {
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * density));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * density));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  resize();

  return {
    resize,
    /** Fewer pixels, for a device that can't keep up. */
    coarser: () => {
      if (density <= 0.5) return;
      density = Math.max(0.5, density * 0.6);
      resize();
    },
    draw: (l, t) => {
      gl.uniform2f(u.uRes, canvas.width, canvas.height);
      gl.uniform1f(u.uTime, t);
      gl.uniform1f(u.uSmear, l.smear);
      gl.uniform1f(u.uBlur, l.blur);
      gl.uniform1f(u.uGain, l.gain);
      gl.uniform1f(u.uOpen, l.open);
      gl.uniform1f(u.uAngle, l.angle);
      gl.uniform1f(u.uScale, l.scale);
      gl.uniform2f(u.uPos, l.x, l.y);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
