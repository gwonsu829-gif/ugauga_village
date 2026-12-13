// A single PN-style edge split for the inspection viewer. Each midpoint is
// projected toward both tangent planes. Clamp the displacement at hard edges.
export function refine({attributes:a, index}){
  const P=a.position.array,N=a.normal.array,count=P.length/3;
  if(!index||!count||index.length>150000)throw Error('invalid geometry');
  const edges=new Map(),cap=count+index.length,arrays={};
  for(const [name,{array,size}] of Object.entries(a)){
    const buf=new array.constructor(cap*size);buf.set(array);arrays[name]=buf;
  }
  const ix=new Uint32Array(index.length*4);
  let total=count;
  const positions=arrays.position,normals=arrays.normal;
  // Protect creases and UV islands with split normals against cracks.
  const first=new Map(),freeze=new Uint8Array(count),keyOf=i=>P[3*i]+'/'+P[3*i+1]+'/'+P[3*i+2];
  for(let i=0;i<count;i++){
    const key=keyOf(i),k=first.get(key);
    if(k===undefined){first.set(key,i);continue}
    freeze[k]=freeze[i]=1;
  }
  const mid=(u,v)=>{
    if(u>v){const t=u;u=v;v=t}
    const id=u*count+v;
    if(edges.has(id))return edges.get(id);
    const j=total++,lo=u*3,hi=v*3;
    edges.set(id,j);
    let du=0,dv=0,dot=0;
    for(let c=0;c<3;c++){
      const delta=P[hi+c]-P[lo+c];
      du+=N[lo+c]*delta;dv+=N[hi+c]*delta;dot+=N[lo+c]*N[hi+c];
    }
    const bend=freeze[u]||freeze[v]?0:Math.max(0,Math.min(.1,(dot-.38)*.25));
    const mag=Math.hypot(N[lo]+N[hi],N[lo+1]+N[hi+1],N[lo+2]+N[hi+2]);
    const base=mag>.01?1:Math.hypot(N[lo],N[lo+1],N[lo+2]);
    for(let c=0;c<3;c++){
      positions[j*3+c]=(P[lo+c]+P[hi+c])*.5+bend*(N[hi+c]*dv-N[lo+c]*du);
      normals[j*3+c]=mag>.01?(N[lo+c]+N[hi+c])/mag:base>1e-6?N[lo+c]/base:Number(c===1);
    }
    for(const [name,b] of Object.entries(a)){
      if(name==='position'||name==='normal'||name==='skinIndex'||name==='skinWeight')continue;
      for(let c=0;c<b.size;c++)arrays[name][j*b.size+c]=(b.array[u*b.size+c]+b.array[v*b.size+c])*.5;
    }
    if(a.skinWeight){
      const weights=new Map();
      for(const base of [u,v])for(let c=0;c<4;c++){
        const key=a.skinIndex.array[4*base+c],w=a.skinWeight.array[4*base+c];
        if(w>0)weights.set(key,(weights.get(key)||0)+w);
      }
      const best=[...weights].sort((x,y)=>y[1]-x[1]).slice(0,4);
      const sum=best.reduce((n,p)=>n+p[1],0);
      best.forEach(([key,w],c)=>{arrays.skinIndex[j*4+c]=key;arrays.skinWeight[j*4+c]=w/sum});
    }
    return j;
  };
  for(let i=0;i<index.length;i+=3){
    const x=index[i],y=index[i+1],z=index[i+2],d=mid(x,y),e=mid(y,z),f=mid(z,x);
    ix.set([x,d,f,d,y,e,f,e,z,d,e,f],4*i);
  }
  const attributes={};
  for(const [name,b] of Object.entries(a))attributes[name]={size:b.size,array:arrays[name].slice(0,total*b.size)};
  return {attributes,index:total<65536?new Uint16Array(ix):ix};
}
if(typeof self!=='undefined' && typeof document==='undefined'){
  self.onmessage=({data})=>{
    const result=refine(data);
    self.postMessage(result,[result.index.buffer,...Object.values(result.attributes).map(b=>b.array.buffer)]);
  };
}

