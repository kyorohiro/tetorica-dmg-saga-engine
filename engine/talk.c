#include "talk.h"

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
