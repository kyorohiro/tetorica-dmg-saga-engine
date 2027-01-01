#include "talk.h"
#include <string.h>

int talk_start(Talk *t, unsigned glyphs){
    if(!glyphs)return 0;
    *t=(Talk){OPENING,glyphs,5};
    return 1;
}

// Starts after reservation. keys is the filtered input at frame entry.
unsigned talk_frame(Talk *t, uint8_t keys, uint8_t speed, uint8_t mask){
    unsigned flags=0;
    switch(t->phase){
    case OPENING:
        if(--t->delay)return 0;
        t->phase=TEXT;
        break;
    case TEXT: break;
    case RELEASE:
        if(!keys)t->phase=POLLING;
        return 0;
    case POLLING:
        if(!keys)return POLL;
        t->phase=CLOSING;
        t->delay=4;
        return POLL|ACCEPT;
    case CLOSING:
        if((t->delay==4&&keys)||--t->delay)return 0;
        t->phase=FIELD;
        return RETURN_FIELD;
    case FIELD: return 0;
    }
    if(t->delay)--t->delay;
    else{
        --t->remaining;
        flags=GLYPH;
        t->delay=(uint8_t)(2*speed);
    }
    keys &= ~mask;
    if(keys&1)t->delay=0;
    else if(t->delay && (keys&2))++t->delay;
    if(!t->delay && !t->remaining){
        t->phase=RELEASE;
        flags|=WAIT;
    }
    return flags;
}

void opening_input_init(OpeningInput *s){
    *s=(OpeningInput){0,0,1,30,6};
}

uint8_t opening_input_sample(OpeningInput *s, uint8_t raw){
    uint8_t keys=s->filtered;
    s->filtered=s->previous & raw;
    s->previous=raw;
    return keys;
}

int opening_talk_request(OpeningInput *s, uint8_t keys){
    if(s->pending){--s->pending;return 0;}
    if(s->last_action!=keys){
        s->last_action=keys;
        s->repeat=30;
    }else if(--s->repeat)return 0;
    else s->repeat=5;
    return keys&1;
}

// WRAM offsets from C000. Return the physical slot, or -1 if unavailable.
int front_speaker(const uint8_t ram[8192]){
    static const int dx[]={0,0,-1,1},dy[]={1,-1,0,0};
    unsigned dir=ram[0x436];
    if(dir>3 || ram[0x43d])return -1;
    int x=ram[0x42c]+(ram[0x42e]>>4)+dx[dir];
    int y=ram[0x42d]+(ram[0x42f]>>4)+dy[dir];
    if(x<0 || x>=64 || y<0 || y>=64 || !(ram[4096+y*64+x]&128))return -1;
    for(int i=0;i<16;i++){
        const uint8_t *s=ram+0x600+16*i;
        if(s[0]&128)continue;
        int tx=s[0]+(s[1]>=128?-1:s[1]!=0);
        int ty=s[2]+(s[3]>=128?-1:s[3]!=0);
        if((tx&63)!=x || ty!=y)continue;
        unsigned a=ram[0x434]&3,b=s[11]&3;
        return a && b && !(a&b)?-1:i;
    }
    return -1;
}

static int direction(int d){return (d>0)-(d<0);}

int npc_step_init(NpcStep *s, unsigned x, unsigned y, int dx, int dy){
    if(x>63 || y>63 || (!!dx==!!dy) || dx < -16 || dx>16 || dy < -16 || dy>16)return 0;
    *s=(NpcStep){x,y,(x+direction(dx))&63,(y+direction(dy))&63,dx,dy};
    return 1;
}

void npc_step_frame(NpcStep *s, int paused){
    if(paused)return;
    int d=s->dx+s->dy;
    if(d==16 || d==-16){
        s->x=s->target_x;
        s->y=s->target_y;
        s->dx=s->dy=0;
    }else{
        s->dx+=direction(s->dx);
        s->dy+=direction(s->dy);
    }
}

int npc_draw(uint8_t ram[8192], const uint8_t table[256], int *direction_out){
    *direction_out=-1;
    if(table[++ram[0xa1]]&3)return -1;
    int slot=table[++ram[0xa0]]&15;
    if(!(ram[0x600+16*slot]&0xc0))*direction_out=table[++ram[0xc0+slot]]&3;
    return slot;
}

static const int dx[]={0,0,-1,1},dy[]={1,-1,0,0};
static unsigned npc_tile(const uint8_t *ram, unsigned cell){
    return cell&64 ? ram[0x500+(cell&31)] : cell&127;
}

enum NpcDecision npc_request(uint8_t ram[8192], unsigned slot, unsigned dir){
    if(slot>=16 || dir>=4)return NPC_EXCLUDED;
    uint8_t *p=ram+0x600+16*slot;
    if(p[0]&0xc0)return NPC_EXCLUDED;
    if(p[1] || p[3] || p[4])return NPC_BUSY;
    int x=p[0]+dx[dir],y=p[2]+dy[dir];
    if(x<0 || x>=64 || y<0 || y>=64)return NPC_OUTSIDE;
    unsigned cell=ram[0x1000+y*64+x];
    if(cell&128)return NPC_OCCUPIED;
    unsigned attr=ram[0x520+(npc_tile(ram,cell)&31)];
    if(attr&128)return NPC_BLOCKED;
    if(attr&p[11])return NPC_LAYER;
    if(!(attr&4)){
        if((attr&3)==3)return NPC_LAYER;
        p[11]=(attr&3) ? 3-(attr&3) : 0;
    }
    p[4]=1;
    p[5]=(p[5]&15)|(dir<<6)|(dir<<4);
    return NPC_ACCEPTED;
}

int npc_begin(uint8_t ram[8192], unsigned slot){
    if(slot>=16)return 0;
    uint8_t *p=ram+0x600+16*slot;
    if(p[4]!=1 || p[1] || p[3])return 0;
    unsigned dir=p[5]>>6;
    int x=p[0]+dx[dir],y=p[2]+dy[dir];
    if(x<0 || x>=64 || y<0 || y>=64)return 0;
    p[1]=dx[dir];
    p[3]=dy[dir];
    p[4]=0;
    ram[0x1000+p[2]*64+p[0]]&=127;
    unsigned dest=0x1000+y*64+x;
    ram[dest]|=128;
    unsigned tile=npc_tile(ram,ram[dest]),attr=ram[0x520+(tile&31)];
    p[6]=(tile&32)!=ram[0x43c] || ((attr&4)&&(p[11]&1)) ? 48 : attr&48;
    return 1;
}

void npc_frame(uint8_t ram[8192], const uint8_t table[256]){
    int dir;
    int slot=npc_draw(ram,table,&dir);
    if(dir>=0)npc_request(ram,slot,dir);
    for(unsigned i=0;i<16;i++){
        uint8_t *p=ram+0x600+i*16;
        if((p[0]&128) || p[2]>=64)continue;
        unsigned axis=p[1]?0:2;
        int delta=p[axis+1];
        if(delta>=128)delta-=256;
        if(delta && delta>-16 && delta<16){
            p[axis+1]+=direction(delta);
            continue;
        }
        if(delta){
            p[axis]=(p[axis]&192)|((p[axis]+direction(delta))&63);
            p[axis+1]=0;
        }
        if(p[4])npc_begin(ram,i);
        else ram[0x1000+64*p[2]+(p[0]&63)]|=128;
    }
}

int npc_opening(uint8_t ram[8192], uint8_t div, const uint8_t cells[4096],
                const uint8_t terrain[4096], const uint8_t attr[32],
                const NpcPlacement *actors, unsigned count){
    if(count>16)return 0;
    memset(ram,0,8192);
    for(unsigned i=0;i<64;i++)ram[0xa0+i]=div+i;
    ram[0xa1]++; /* One earlier gate draw on this boot path. */
    memcpy(ram+4096,cells,4096);
    memcpy(ram+0x520,attr,32);
    for(unsigned i=0;i<4096;i++)
        if(cells[i]&64)ram[0x500+(cells[i]&31)]=terrain[i];
    for(unsigned i=0;i<16;i++)ram[0x600+16*i]=128;
    for(unsigned i=0;i<count;i++){
        const NpcPlacement *a=actors+i;
        if(!a->slot || a->slot>16 || a->x>=64 || a->y>=64)return 0;
        uint8_t *p=ram+0x600+16*(a->slot-1);
        if(!(p[0]&128))return 0;
        const unsigned tile=terrain[64*a->y+a->x],flags=attr[tile&31];
        p[0]=a->x|(a->fixed?64:0);
        p[2]=a->y;
        p[5]=a->direction*0x50+a->pose;
        p[6]=(tile&32)?48:flags>=192?0:flags&48;
        p[8]=a->image_slot<<4;
        p[9]=a->event;
        p[10]=a->type;
        if(!(flags&132))p[11]=(uint8_t[]){0,2,1,0}[flags&3];
        p[12]=a->bit;
    }
    return 1;
}

void npc_face_speaker(uint8_t ram[8192], unsigned slot){
    if(slot>=16 || ram[0x436]>3)return;
    uint8_t *pose=ram+0x605+16*slot;
    if((*pose&15)!=3)*pose=(ram[0x436]^1)*0x50+(*pose&15);
}

/* Opening dialogue only. The next field rebuild replaces this scratch area. */
void opening_window(uint8_t ram[8192]){
    for(unsigned y=0;y<8;y++){
        uint8_t *row=ram+0x1000+20*y;
        row[0]=y==0?0xf7:y==7?0xfc:0xfa;
        memset(row+1,y==0?0xf8:y==7?0xfd:0xff,18);
        row[19]=y==0?0xf9:y==7?0xfe:0xfb;
    }
}

unsigned npc_sprites(uint8_t ram[8192], NpcSprite rows[16]){
    unsigned count=0, offset=16;
    for(unsigned slot=0;slot<16;slot++){
        uint8_t *p=ram+0x600+slot*16;
        if(p[0]&128)continue;
        uint8_t dx=(p[0]&63)-ram[0x42c],dy=p[2]-ram[0x42d];
        if(dx>=11 || dy>=9)continue;
        p[7]=offset;
        rows[count++]=(NpcSprite){slot,offset,16*dx+p[1],16*(dy+1)+p[3]};
        if(offset<160)offset+=16;
    }
    ram[0x47f]=offset;
    return count;
}

void npc_scroll(uint8_t ram[8192], uint8_t scroll_y, uint8_t scroll_x){
    unsigned direction=ram[0x43d];
    if(!direction)return;
    unsigned horizontal=direction>=3;
    unsigned phase=(horizontal ? scroll_x+8u : scroll_y)&15;
    int delta=(16-phase)&15;
    if(direction==2 || direction==3)delta-=16;
    for(unsigned i=16+horizontal;i<ram[0x47f];i+=4){
        ram[i]+=delta;
        ram[256+i]+=delta;
    }
}

static void draw_actor(uint8_t *ram, const uint8_t *layout, NpcSprite s,
                       uint8_t tile, uint8_t layer){
    for(unsigned q=0;q<4;q++){
        const uint8_t *part=layout+8*q;
        unsigned priority=(layer&(q<2?32:16))?128:0;
        for(unsigned f=0;f<2;f++){
            uint8_t *o=ram+256*f+s.offset+4*q;
            o[0]=s.y+8*(q/2)+part[f];
            o[1]=s.x+8*(q%2)+part[3-f];
            o[2]=tile+part[4+f];
            o[3]=priority|part[7-f];
        }
    }
}

int npc_tiles(const uint8_t *images, unsigned count, const uint8_t banks[32768],
              uint8_t vram[2048]){
    if(count>6)return 0;
    for(unsigned i=0;i<count;i++)if(images[i]>=128)return 0;
    for(unsigned i=0;i<count;i++)
        memcpy(vram+256*(i+1),banks+256*images[i],256);
    return 1;
}

void shared_tiles(const uint8_t bank03[16384], uint8_t vram[2048]){
    memcpy(vram+0x700,bank03+0x3f00,256);
}

int leader_tiles(const uint8_t party[161], const uint8_t images[256],
                 const uint8_t tiles[16384], uint8_t vram[256]){
    for(unsigned i=0;i<5;i++){
        unsigned slot=i==4?4:(party[160]>>(2*i))&3;
        const uint8_t *member=party+32*slot;
        if(member[6]&16)continue;
        unsigned image=images[member[4]];
        if(image>=64)return -1;
        memcpy(vram,tiles+256*image,256);
        return (int)slot;
    }
    return -1;
}

int leader_render(uint8_t ram[8192], const uint8_t bank[1024]){
    if(ram[0x45b]){
        memset(ram,0,16);
        memset(ram+256,0,16);
        return 1;
    }
    unsigned kind=ram[0x431],dir=(ram[0x436]&3)*32;
    unsigned base=ram[0x437] && (kind==0 || kind==2)
        ? 384+kind*128+dir
        : (ram[0x433]-64u)*256+((ram[0x432]+dir)&255);
    if(base>=1024 || base%32)return 0;
    uint8_t tile=ram[0x430];
    NpcSprite leader={0,0,ram[0x42e],ram[0x42f]+16};
    draw_actor(ram,bank+base,leader,(tile<<4)|(tile>>4),ram[0x43b]);
    return 1;
}

void npc_render(uint8_t ram[8192], const uint8_t bank[1024]){
    NpcSprite rows[16];
    unsigned count=npc_sprites(ram,rows);
    for(unsigned n=0;n<count && rows[n].offset<160;n++){
        NpcSprite s=rows[n];
        const uint8_t *p=ram+0x600+16*s.slot;
        unsigned base=(p[5]&7)*128+(p[5]&0x30)*2;
        draw_actor(ram,bank+base,s,p[8],p[6]);
    }
    for(unsigned i=ram[0x47f];i<160;i+=4)ram[i]=ram[i+256]=0;
}

uint8_t prepare_sprite_page(uint8_t ram[8192], uint8_t mode){
    uint8_t page=0xc0+((++ram[0x4ff]>>4)&1);
    if(ram[0x7de]){
        unsigned size=mode?144:160;
        memcpy(ram+0xc00,ram+(page-0xc0)*256,size);
        for(unsigned i=0;i<size;i+=4)
            if(ram[0xc00+i]>=90)ram[0xc00+i]=0;
        page=0xcc;
    }
    ram[0x7df]=page;
    return page;
}

void transfer_menu_terrain(uint8_t vram[8192],int restore){
    uint8_t *tile=vram+0x1600;
    for(unsigned i=0;i<9;i++){
        uint8_t *backup=vram+(i?0x1c14+32*(i-1):0x1e40);
        unsigned size=i?8:448;
        if(restore)memcpy(tile,backup,size);
        else memcpy(backup,tile,size);
        tile+=size;
    }
}

int terrain_tiles(unsigned set,const uint8_t lists[2048],const uint8_t bank02[16384],uint8_t out[2048]){
    if(set>=64)return 0;
    for(unsigned i=0;i<32;i++)
        memcpy(out+64*i,bank02+64*lists[32*set+i],64);
    return 1;
}

static unsigned next_terrain_row(unsigned cursor){
    return cursor==14?32:cursor==46?0:cursor+2;
}

unsigned animate_terrain_row(uint8_t pair[128],unsigned cursor,unsigned mode){
    if(mode>3 || cursor>46 || (cursor&17))return cursor;
    if(mode)return scroll_terrain_row(pair+64,cursor,mode);
    for(unsigned side=0;side<=16;side+=16){
        for(unsigned i=cursor+side;i<cursor+side+2;i++){
            uint8_t tmp=pair[i];
            pair[i]=pair[i+64];
            pair[i+64]=tmp;
        }
    }
    return next_terrain_row(cursor);
}

unsigned scroll_terrain_row(uint8_t block[64],unsigned cursor,unsigned speed){
    if(!speed || cursor>46 || (cursor&17))return cursor;
    for(unsigned i=cursor;i<cursor+2;i++){
        unsigned row=block[i]*256u+block[i+16],shift=speed%16;
        uint16_t rotated=(uint16_t)((row>>shift)|(row<<(16-shift)));
        block[i]=rotated>>8;
        block[i+16]=(uint8_t)rotated;
    }
    return next_terrain_row(cursor);
}

int place_background(uint8_t bg[1024],const uint8_t terrain[4096],uint8_t x,uint8_t y,
                     unsigned offset,unsigned layer,unsigned strip){
    if(offset>=1024 || (offset&33) || (layer!=0 && layer!=32) || strip>2)return 0;
    unsigned width=strip==2?1:11,height=strip==1?1:9;
    for(unsigned j=0;j<height;j++)for(unsigned i=0;i<width;i++){
        uint8_t sx=x+i,sy=y+j;
        unsigned cell=sx<64 && sy<64?terrain[sy*64+sx]:0;
        unsigned tile=((cell&32)==layer?cell&31:layer?1:2)*4;
        unsigned p=((offset/32+2*j)%32)*32+(offset+2*i)%32;
        for(unsigned k=0;k<4;k++)bg[p+32*(k/2)+k%2]=tile+k;
    }
    return 1;
}

FieldCamera field_camera(uint8_t player_x,uint8_t player_y){
    return (FieldCamera){.x=player_x-5,.y=player_y-4,.scx=8,.lcd_x=8};
}

static unsigned camera_offset(unsigned origin,int dx,int dy){
    unsigned col=(origin+2*dx)&31;
    unsigned row=(origin+64*dy)&992;
    return row+col;
}

int advance_camera(FieldCamera *c,unsigned step,uint8_t bg[1024],const uint8_t terrain[4096],unsigned layer){
    if(step>4)return 0;
    c->lcd_y=c->scy;
    c->lcd_x=c->scx;
    unsigned d=c->direction;
    if(c->pending){
        unsigned offset=camera_offset(c->offset,d==4?11:0,d==1?9:0);
        if(!place_background(bg,terrain,c->x+(d==4?10:0),c->y+(d==1?8:0),
                             offset,layer,d>=3?2:1))return 0;
        c->offset=camera_offset(c->offset,d==4,d==1);
        c->pending=0;
    }
    if(d){
        uint8_t *axis=d>=3?&c->scx:&c->scy;
        *axis+=d==1||d==4?1:-1;
        if((*axis&15)==(d>=3?8:0))c->direction=0;
    }
    if(step){
        if(c->direction)return 0;
        c->direction=step;
        c->pending=1;
        c->x+=(step==4)-(step==3);
        c->y+=(step==1)-(step==2);
        c->offset=camera_offset(c->offset,-(step==3),-(step==2));
    }
    return 1;
}

/* 1BF0. The caller resolves the numbered cell and supplies its event. */
int field_transfer(FieldPosition *p,unsigned type,unsigned number,const uint8_t destinations[2048]){
    if((type!=5 && type!=6)||number>255||p->x>=64||p->y>=64||p->direction>3)return 0;
    int returning=type==6 && number==255;
    const uint8_t *record=returning?p->saved:destinations+1024*(type-5)+4*number;
    uint16_t target=record[0]+256*record[1];
    if(target<0x4000||target>=0x8000)return 0;
    if(!returning){
        p->saved[0]=p->address&255;
        p->saved[1]=p->address>>8;
        p->saved[2]=p->x|((p->direction^1)<<6);
        p->saved[3]=(p->y+1)|(record[3]&128);
    }
    p->address=target;
    p->x=record[2]&63;
    p->y=record[3]&63;
    p->direction=record[2]>>6;
    p->skip_terrain_load=(record[3]>>6)&1;
    return 1;
}

/* Rev 0 north exit, starting with the first fade write. */
int north_exit_frame(enum NorthRoute route, unsigned frame, uint8_t initial_counter, NorthExitFrame *out){
    if((unsigned)route>NORTH_REUSE)return 0;
    unsigned resume=route==NORTH_OUT?46:route==NORTH_BACK?45:21;
    unsigned pause=route==NORTH_OUT?11:route==NORTH_BACK?12:0;
    if(frame>resume+30)return 0;
    unsigned limit=frame<21?2-frame/7:frame<resume+9?0:1+(frame-resume-9)/7;
    unsigned palette=0;
    for(unsigned shift=0;shift<8;shift+=2){
        unsigned shade=(0xd2>>shift)&3;
        palette|=(shade<limit?shade:limit)<<shift;
    }
    unsigned elapsed=frame<=20?frame:frame<resume?20:frame-pause;
    *out=(NorthExitFrame){palette,0xc0+(((initial_counter+elapsed)>>4)&1),
        frame<=20||frame>=resume,frame>=resume,frame>=resume+30};
    return 1;
}
