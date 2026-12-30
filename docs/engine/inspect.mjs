import {pixel,scanline} from './video.mjs';

const hex=n=>'$'+n.toString(16).toUpperCase().padStart(2,'0');
const $=id=>document.getElementById(id);

export function inspector(getActors){
  const canvas=$('atlas'),ctx=canvas.getContext('2d');
  const tabs=document.querySelectorAll('[data-view]');
  let v,view='events',cache,source,cell=0;

  function describe(){
    const tiles=view==='tiles';
    const id=tiles?cell:v[view][cell];
    const base=view==='bg'?0x9800:0x9c00;
    const address=tiles?'':hex(base+cell)+' → ';
    $('cell').textContent=address+'ID '+hex(id)+' · '+hex(0x8000+16*id)+(id>=v.tileCount?' 未使用':'');
  }

  function memory(){
    const tiles=view==='tiles',cols=tiles?16:32,size=cols*8;
    const key=tiles?v.vram:v[view];
    if(source!==key){
      canvas.width=canvas.height=size;
      cache=ctx.createImageData(size,size);
      for(let y=0;y<size;y++) for(let x=0;x<size;x++){
        const i=(y>>3)*cols+(x>>3);
        const id=tiles?i:key[i];
        const shade=255-85*pixel(v.vram,id,x,y);
        const p=(y*size+x)*4;
        cache.data[p]=cache.data[p+1]=cache.data[p+2]=shade;
        cache.data[p+3]=id<v.tileCount?255:0;
      }
      source=key;
    }
    ctx.putImageData(cache,0,0);
    ctx.strokeStyle='#ef5828';
    if(view==='bg') ctx.strokeRect(v.scx+.5,v.scy+.5,159,143);
    if(view==='win' && v.wy<144) ctx.strokeRect(.5,.5,159,143-v.wy);
    describe();
  }
  canvas.onpointermove=canvas.onpointerdown=e=>{
    const cols=view==='tiles'?16:32;
    const index=(pos,length)=>Math.min(cols-1,Math.max(0,Math.floor(pos*cols/length)));
    cell=index(e.offsetX,canvas.clientWidth)+cols*index(e.offsetY,canvas.clientHeight);
    describe();
  };

  function sprites(){
    const y=Number($('line').value),offsets=scanline(v.oam,y);
    const rows=[];
    for(let p=0;p<v.oam.length;p+=4){
      const [oy,ox,id,flags]=v.oam.subarray(p,p+4);
      if(!oy) continue;
      const row=document.createElement('tr');
      if(offsets.includes(p)) row.className='selected';
      const slot=p/4-4;
      const label=slot<0?'主人公':slot%6>=4?'印':getActors()[Math.floor(slot/6)]?.name;
      for(const value of [p/4,ox-8,oy-16,hex(id),hex(flags),label])
        row.insertCell().textContent=value;
      rows.push(row);
    }
    $('usage').textContent='Y '+y+' · '+offsets.length+' / 10 枚　画面全体 '+rows.length+' / 40 枚';
    document.querySelector('#sprites tbody').replaceChildren(...rows);
  }
  $('line').oninput=sprites;

  function update(next){
    v=next;
    if(view==='events') return;
    $('stats').textContent='タイル '+v.tileCount+' / 256　SCX '+v.scx+'　SCY '+v.scy+'　Window '+(v.wy===144?'OFF':'WY '+v.wy);
    if(view==='oam') sprites();
    else memory();
  }
  for(const tab of tabs) tab.onclick=()=>{
    view=tab.dataset.view;
    for(const t of tabs) t.setAttribute('aria-pressed',t===tab);
    $('events').hidden=view!=='events';
    $('inspect').hidden=view==='events';
    $('sprites').hidden=view!=='oam';
    $('memory').hidden=view==='oam';
    cell=0;
    update(v);
  };
  return update;
}
