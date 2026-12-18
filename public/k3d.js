// Live 3D mark: a small ray marcher. The still image stays underneath and remains if the GPU is slow or missing.
const FS = `precision highp float;uniform vec2 R;uniform vec3 A;uniform vec2 L;uniform float T;
float s2(vec2 p){vec2 b=abs(p-vec2(-.48,0.))-vec2(.18,.84);float d=length(max(b,0.))+min(max(b.x,b.y),0.);vec2 q=vec2(p.x+.18,abs(p.y)-.84);vec2 e=vec2(abs(length(q)-.66)-.18,max(-q.x,q.y));return min(d,length(max(e,0.))+min(max(e.x,e.y),0.));}
vec3 loc(vec3 p){float c=cos(A.x),s=sin(A.x);return vec3(c*p.x-s*p.z,p.y,s*p.x+c*p.z);}
float map(vec3 p){p=loc(p);vec2 w=vec2(s2(p.xy)+.04,abs(p.z)-.2);return length(max(w,0.))+min(max(w.x,w.y),0.)-.04;}
vec3 nor(vec3 p){vec2 e=vec2(.004,-.004);return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));}
float wall(vec2 p){vec2 d=p-L;float r=dot(d,d),u=d.x*.682+d.y*.731,w=-d.x*.731+d.y*.682;float g=.15*exp(-r/.5)+.075*exp(-r/2.4)+.003;g+=.6*(.22*exp(-w*w/.028)+.07*exp(-(w-.55)*(w-.55)/.01)+.06*exp(-(w+.46)*(w+.46)/.04))*exp(-u*u/4.)*(.85+.15*sin(T*.5+w*4.));return g*(.1+.9*smoothstep(-1.1,.5,p.y));}
float bx(vec3 d,vec3 c,float a,float b){float k=dot(d,c);if(k<=0.)return 0.;vec3 p=d/k,x=normalize(cross(vec3(0,1,0),c)),y=cross(c,x);return smoothstep(a+.12,a-.12,abs(dot(p,x)))*smoothstep(b+.12,b-.12,abs(dot(p,y)));}
float shade(vec3 p,vec3 d){vec3 n=nor(p),k=normalize(vec3(.35+L.x*.25,.8,.75));float ao=1.,h;for(int i=1;i<4;i++){h=.09*float(i);ao-=.55*(h-map(p+n*h))/float(i);}
float c=.006+.022*max(dot(n,k),0.)+.10*max(dot(n,normalize(vec3(L,-1.2))),0.);c*=clamp(ao,.25,1.);
vec3 r=reflect(d,n);float f=.20+.80*pow(1.-max(dot(n,-d),0.),5.);float lo=.28+.72*smoothstep(-.45,.45,p.y);return lo*c+lo*f*(.30*smoothstep(-.35,.9,r.y+r.x*.35)+3.4*bx(r,normalize(vec3(.1,1.,.5)),.8,.2)+3.*bx(r,normalize(vec3(1.,.1,.12)),.12,.9)+2.4*bx(r,normalize(vec3(-1.,.15,.35)),.14,1.));}
float go(vec3 o,vec3 d,float px,out float cov,out vec3 q){float b=dot(o,d),c=dot(o,o)-1.45,h=b*b-c;cov=0.;q=o;if(h<0.)return -1.;h=sqrt(h);float t=max(-b-h,0.),e=-b+h,m=1e3;if(e<0.)return -1.;
for(int i=0;i<56;i++){vec3 p=o+d*t;float k=map(p),a=k/px;if(a<m){m=a;q=p;}if(k<.0008){cov=1.;return t;}t+=k*.95;if(t>e)break;}cov=clamp(1.-m,0.,1.);return -1.;}
void main(){vec2 g=(gl_FragCoord.xy-.5*R)/R.y*3.;vec3 o=vec3(0.,0.,7.5),d=normalize(vec3(g.x,g.y+.02,-7.5));float px=3./R.y,cv;vec3 q;float c;float tf=d.y<-.0001?(-.846-o.y)/d.y:-1.,tw=(-2.2-o.z)/d.z;
if(tf>0.&&tf<tw){vec3 p=o+d*tf;float f=.1+.9*pow(1.+d.y,5.);f*=exp(-max(0.,p.z-1.)*.5);vec3 r=vec3(d.x,-d.y,d.z);float v;vec3 z;float t=go(p+vec3(0,.002,0),r,.03,v,z);vec3 w=p+r*((-2.2-p.z)/r.z);c=wall(w.xy);if(v>0.)c=mix(c,shade(z,r)*exp(-(z.y+.846)*1.5),v);c*=f;}else{vec3 w=o+d*tw;c=wall(w.xy);}
go(o,d,px,cv,q);if(cv>0.&&(tf<0.||length(q-o)<tf+.02))c=mix(c,shade(q,d),cv);
c*=.92;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),.4545);c*=smoothstep(0.,.14,gl_FragCoord.y/R.y);c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/160.;gl_FragColor=vec4(vec3(c),1.);}`;
export function start(cv) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const gl = cv.getContext('webgl', { antialias: false, powerPreference: 'high-performance' }); if (!gl) return;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(P, x); };
  const P = gl.createProgram(); sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'); sh(gl.FRAGMENT_SHADER, FS); gl.linkProgram(P); gl.useProgram(P);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(P, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(P, 'p'), 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(P, n), R = U('R'), A = U('A'), L = U('L'), T = U('T');
  const sizes = [[1440, 810], [1120, 630], [832, 468], [640, 360]]; let level = innerWidth < 700 ? 1 : 0, mx = 0, my = 0, x = 0, y = 0, seen = true, last = 0, slow = 0, good = 0, raf;
  const size = () => { [cv.width, cv.height] = sizes[level]; gl.viewport(0, 0, cv.width, cv.height); }; size();
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  const stop = () => { cancelAnimationFrame(raf); cv.classList.remove('live'); seen = false; io.disconnect(); };
  const draw = t => {
    raf = requestAnimationFrame(draw); const dt = t - last; last = t;
    if (good + slow > 2 && dt < 1000) { if (dt > 42) { if (++slow > 8 && !window.kazvoForce) { slow = good = 0; if (++level >= sizes.length) return stop(); size(); } } else { good++; slow = Math.max(0, slow - 1); } } else good++;
    if (good > 12 || window.kazvoForce) cv.classList.add('live');
    x += (mx - x) * .05; y += (my - y) * .05; const s = t / 1000;
    gl.uniform2f(R, cv.width, cv.height); gl.uniform3f(A, .46 + Math.sin(s * .45) * .16 + x * .3, 0, 0); gl.uniform2f(L, .55 + x * .6 + Math.sin(s * .3) * .15, .95 - y * .3); gl.uniform1f(T, s); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const io = new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); if (e.isIntersecting) { last = performance.now(); slow = good = 0; raf = requestAnimationFrame(draw); } }); io.observe(cv);
}
