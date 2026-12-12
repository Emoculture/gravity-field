import {PARTICLE_LIMIT} from './gravity-particles.js';

const vertex=`#version 300 es
layout(location=0) in vec4 aSprite;
layout(location=1) in vec4 aBox;
layout(location=2) in vec4 aPose;
layout(location=3) in float aGlow;
uniform vec2 uSize;
out vec2 vUV, vPosition;
flat out vec4 vBox,vPose;
flat out vec2 vLook;
const vec2 corners[6]=vec2[](vec2(-1.,-1.),vec2(1.,-1.),vec2(-1.,1.),vec2(-1.,1.),vec2(1.,-1.),vec2(1.,1.));
void main(){
  vUV=corners[gl_VertexID];
  vPosition=aSprite.xy + vUV * aSprite.z * (1.45 + 1.65*aGlow);
  vBox=aBox;vPose=aPose;vLook=vec2(aSprite.w,aGlow);
  gl_Position=vec4((vPosition/uSize)*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;
const fragment=`#version 300 es
precision highp float;
uniform highp sampler2D uPaths;
uniform vec3 uColor;
in vec2 vUV,vPosition;
flat in vec4 vBox,vPose;
flat in vec2 vLook;
out vec4 outColor;
float boxDist(vec2 p,vec2 b,float r){
  vec2 q=abs(p)-b+r;
  return length(max(q,0.))+min(max(q.x,q.y),0.)-r;
}
float polyDist(vec2 p,int n,int id) {
  float d2=1e15;
  bool positive=false,negative=false;
  for(int j=0;j<n;j++){
    vec4 line=texelFetch(uPaths,ivec2(j,id),0);
    vec2 a=p-line.xy,b=line.zw;
    vec2 nearest=a-b*clamp(dot(a,b)/max(dot(b,b),1e-8),0.,1.);
    d2=min(d2,dot(nearest,nearest));
    float side=a.x*b.y-a.y*b.x;
    positive=positive||side>0.;negative=negative||side<0.;
  }
  return (positive&&negative?1.:-1.)*sqrt(d2);
}
void main(){
  vec2 v=vPosition-vBox.xy;
  vec2 p=vec2(dot(v,vPose.xy),dot(v,vec2(-vPose.y,vPose.x)));
  float d=vPose.z<0.?polyDist(p,int(-vPose.z),int(vPose.w)):boxDist(p,vBox.zw,vPose.z);
  float mask=1.-smoothstep(-1.25,0.,d);
  if(mask<=0.)discard;
  float sq=dot(vUV,vUV);
  float core=exp(-sq*(4.2+vLook.y*10.));
  float halo=exp(-sq*5.8)*vLook.y*.35*(1.-smoothstep(.72,1.,sq));
  float alpha=clamp((core + halo)*vLook.x*mask,0.,.9);
  vec3 color=mix(uColor,vec3(1.),core*.55);
  outColor=vec4(color*alpha,alpha);
}`;

export function createParticlePass(gl){
  let program,vao,buffer;
  function destroy(){
    if(!gl.isContextLost()){
      if(vao)gl.deleteVertexArray(vao);
      if(buffer)gl.deleteBuffer(buffer);
      if(program)gl.deleteProgram(program);
    }
    vao=buffer=program=null;
  }
  try{
    program=gl.createProgram();
    if(!program)throw Error('particle program allocation');
    for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type);
      if(!shader)throw Error('particle shader allocation');
      try{
        gl.shaderSource(shader,src);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program,shader);
      }finally{gl.deleteShader(shader);}
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    vao=gl.createVertexArray();buffer=gl.createBuffer();
    if(!vao||!buffer)throw Error('particle geometry allocation');
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,PARTICLE_LIMIT*13*4,gl.DYNAMIC_DRAW);
    for(let i=0;i<4;i++){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===3?1:4,gl.FLOAT,false,52,16*i);
      gl.vertexAttribDivisor(i,1);
    }
    gl.bindVertexArray(null);
  }catch(error){gl.bindVertexArray(null);destroy();throw error;}
  const geometry=new Float32Array(PARTICLE_LIMIT*13), ids=new Map();
  const size=gl.getUniformLocation(program,'uSize'),color=gl.getUniformLocation(program,'uColor'),paths=gl.getUniformLocation(program,'uPaths');
  function draw({sprites,shapes,boxes,poses,width,height,quality,tint,light}){
    if(!sprites?.length||quality==='static')return 0;
    ids.clear();
    for(let i=0;i<shapes.length;i++)if(shapes[i].id!=null)ids.set(shapes[i].id,i);
    let count=0;
    for(let j=0;j<Math.min(sprites.length,PARTICLE_LIMIT);j++){
      const s=sprites[j],idx=ids.get(s?.shapeId);
      if(idx===undefined||!Number.isFinite(s.x+s.y+s.size+s.alpha+s.glow)||s.size<=0||s.alpha<=0)continue;
      if(s.x< -40||s.y< -40||s.x>width+40||s.y>height+40)continue;
      const i=idx*4,k=count++*13;
      geometry[k]=s.x;geometry[k+1]=s.y;geometry[k+2]=Math.min(s.size,14);geometry[k+3]=Math.min(s.alpha,1);
      geometry[k+4]=boxes[i];geometry[k+5]=boxes[i+1];geometry[k+6]=boxes[i+2];geometry[k+7]=boxes[i+3];
      geometry[k+8]=poses[i];geometry[k+9]=poses[i+1];geometry[k+10]=poses[i+2];geometry[k+11]=idx;
      geometry[k+12]=Math.min(Math.max(0,s.glow),1)*(quality==='eco'?.65:1);
    }
    if(!count)return 0;
    gl.useProgram(program);gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,geometry,0,count*13);
    gl.uniform2f(size,width,height);
    gl.uniform3f(color,(light?.08:.36)+tint[0]*(light?.25:.60),(light?.21:.50)+tint[1]*(light?.35:.44),
      (light?.36:.62)+tint[2]*(light?.41:.37));
    gl.uniform1i(paths,1);
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    try{gl.drawArraysInstanced(gl.TRIANGLES,0,6,count);}
    finally{gl.disable(gl.BLEND);gl.bindVertexArray(null);}
    return count;
  }
  return {draw,destroy};
}
