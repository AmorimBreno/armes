const LB=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
const LE=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
const DB=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
const DE=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
const ORDER=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
function build(lens){
  const count=new Array(16).fill(0);
  for(const l of lens)count[l]++;
  count[0]=0;
  let left=1;
  for(let i=1;i<16;i++){left<<=1;left-=count[i];if(left<0)throw new Error('código sobre-subscrito');}
  const offs=new Array(16).fill(0);
  for(let i=1;i<15;i++)offs[i+1]=offs[i]+count[i];
  const symbols=new Array(lens.length);
  for(let s=0;s<lens.length;s++)if(lens[s])symbols[offs[lens[s]]++]=s;
  return {count,symbols};
}
let FIXL,FIXD;
export function inflate(src){
  let pos=0,bitbuf=0,bitcnt=0;
  let out=new Uint8Array(Math.max(1024,src.length*4)),op=0;
  const bits=n=>{
    if(n===0)return 0;
    while(bitcnt<n){if(pos>=src.length)throw new Error('truncado');bitbuf|=src[pos++]<<bitcnt;bitcnt+=8;}
    const v=bitbuf&((1<<n)-1);bitbuf>>>=n;bitcnt-=n;return v;
  };
  const ensure=n=>{if(op+n>out.length){let l=out.length*2;while(l<op+n)l*=2;const o=new Uint8Array(l);o.set(out);out=o;}};
  const decode=h=>{
    let code=0,first=0,index=0;
    for(let len=1;len<16;len++){
      code|=bits(1);
      const c=h.count[len];
      if(code-c<first)return h.symbols[index+(code-first)];
      index+=c;first+=c;first<<=1;code<<=1;
    }
    throw new Error('código inválido');
  };
  let last;
  do{
    last=bits(1);
    const type=bits(2);
    if(type===0){
      bitbuf=0;bitcnt=0;
      if(pos+4>src.length)throw new Error('truncado');
      const len=src[pos]|(src[pos+1]<<8),nlen=src[pos+2]|(src[pos+3]<<8);
      if(len!==(~nlen&0xffff))throw new Error('LEN/NLEN');
      pos+=4;
      if(pos+len>src.length)throw new Error('truncado');
      ensure(len);out.set(src.subarray(pos,pos+len),op);op+=len;pos+=len;
    }else if(type===3){throw new Error('tipo de bloco 3');}
    else{
      let hl,hd;
      if(type===1){
        if(!FIXL){const l=[];for(let i=0;i<288;i++)l.push(i<144?8:i<256?9:i<280?7:8);FIXL=build(l);FIXD=build(new Array(30).fill(5));}
        hl=FIXL;hd=FIXD;
      }else{
        const nlen=bits(5)+257,ndist=bits(5)+1,ncode=bits(4)+4;
        if(nlen>286||ndist>30)throw new Error('contagens');
        const cl=new Array(19).fill(0);
        for(let i=0;i<ncode;i++)cl[ORDER[i]]=bits(3);
        const ch=build(cl);
        const lens=[];
        while(lens.length<nlen+ndist){
          const sym=decode(ch);
          if(sym<16)lens.push(sym);
          else{
            let rep,val=0;
            if(sym===16){if(!lens.length)throw new Error('16 sem anterior');val=lens[lens.length-1];rep=3+bits(2);}
            else if(sym===17)rep=3+bits(3);
            else rep=11+bits(7);
            if(lens.length+rep>nlen+ndist)throw new Error('repetição passa do total');
            while(rep--)lens.push(val);
          }
        }
        if(lens[256]===0)throw new Error('sem fim de bloco');
        hl=build(lens.slice(0,nlen));hd=build(lens.slice(nlen));
      }
      for(;;){
        let sym=decode(hl);
        if(sym<256){ensure(1);out[op++]=sym;}
        else if(sym===256)break;
        else{
          sym-=257;
          if(sym>=29)throw new Error('símbolo de comprimento');
          const len=LB[sym]+bits(LE[sym]);
          const ds=decode(hd);
          if(ds>=30)throw new Error('símbolo de distância');
          const dist=DB[ds]+bits(DE[ds]);
          if(dist>op)throw new Error('distância longe demais');
          ensure(len);
          for(let i=0;i<len;i++){out[op]=out[op-dist];op++;}
        }
      }
    }
  }while(!last);
  return out.slice(0,op);
}
