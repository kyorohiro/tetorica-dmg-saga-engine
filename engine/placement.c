#include "placement.h"
#include <stdlib.h>

static int inside(int x,int y) {
    return x>=0 && x<64 && y>=0 && y<64;
}
static void plot(Placement *p,int x,int y,uint8_t tile) {
    if(inside(x,y)) p->cells[y*64+x]=tile;
}

// Signed 8.8 high byte, independent of how a compiler shifts negatives.
static int whole(int value) {
    return value/256 - (value%256<0);
}

int placement_continue(const uint8_t states[16],unsigned id,unsigned min,unsigned max) {
    return id<16 && min<=states[id] && states[id]<=max;
}

int placement_draw(Placement *p,unsigned op,int x,int y,uint8_t a,uint8_t b,
                   const uint8_t *arc,size_t pairs) {
    if(!inside(x,y)) return 0;
    int u=p->x,v=p->y;
    switch(op) {
    case 1: plot(p,x,y,a); break;
    case 2: p->x=x; p->y=y; break;
    case 3: case 4:
        for(int j=0;j<=abs(y-v);j++)
            for(int i=0;i<=abs(x-u);i++)
                if(op==4 || !i || !j || i==abs(x-u) || j==abs(y-v))
                    plot(p,(x<u?x:u)+i,(y<v?y:v)+j,((i+j)&1)?b:a);
        break;
    case 5: {
        int radius=abs(x-u)+abs(y-v);
        if(radius>=8) {
            int dx=(x-u)*256,dy=(y-v)*256;
            for(int i=0;i<=8*radius;i++) {
                // 00:243D uses the updated dx for the second division.
                dx+=dy/radius;
                dy-=dx/radius;
                plot(p,u+whole(dx),v+whole(dy),a);
            }
            break;
        }
        if(!radius || !arc || !pairs) return 0;
        for(size_t i=0;i<pairs;i++) {
            int dx=arc[2*i],dy=arc[2*i+1];
            for(int k=0;k<4;k++) {
                plot(p,u+dx,v+dy,a);
                int next=dy;
                dy=-dx;
                dx=next;
            }
        }
        break;
    }
    case 6: case 9: {
        if(op==9) { u=p->last_x; v=p->last_y; }
        int dx=abs(x-u),dy=abs(y-v),sx=x<u?-1:1,sy=y<v?-1:1;
        int length=dx>=dy?dx:dy, error=length>1?length/2:1;
        for(int i=0;i<=length;i++) {
            plot(p,u,v,(i&1)?b:a);
            error+=dx>=dy?dy:dx;
            if(dx>=dy || error>length) u+=sx;
            if(dy>dx || error>length) v+=sy;
            if(error>length) error-=length;
        }
        p->last_x=x;
        p->last_y=y;
        break;
    }
    case 7:
        for(int i=0;i<4096;i++) p->cells[i]=((i^(i>>6))&1)?y:x;
        break;
    case 8: {
        uint8_t target=p->cells[v*64+u];
        for(int sign=1;sign>=-1;sign-=2) {
            for(int j=v-(sign<0);inside(u,j)&&p->cells[j*64+u]==target;j+=sign) {
                uint8_t *row=p->cells+64*j;
                for(int i=u;i<64&&row[i]==target;i++) row[i]=x;
                for(int i=u-1;i>=0&&row[i]==target;i--) row[i]=x;
            }
        }
        break;
    }
    default: return 0;
    }
    return 1;
}

int placement_events(Placement *p,unsigned tile_count) {
    unsigned count=0;
    if(tile_count>15) return 0;
    for(int i=0;i<4096;i++) {
        unsigned tile=p->cells[i]&31;
        if(tile<3 || tile>=3+tile_count) continue;
        if(count==32) return 0;
        p->cells[i]=(p->cells[i]&32)|64|count++;
    }
    return 1;
}

int placement_mark(Placement *p,int x,int y) {
    if(!inside(x,y)) return 0;
    p->cells[y*64+x]|=128;
    return 1;
}

// On foot, one input poll followed by 16 frames of movement.
enum WalkResult placement_down(Placement *p, FieldWalker *w,
                               const uint8_t attributes[32], int down) {
    static const uint8_t masks[]={0,2,1,0};
    if(!inside(w->x,w->y)) return WALK_UNSUPPORTED;
    unsigned at=64*w->y+w->x;
    if(w->remaining) {
        if(w->remaining==16) p->cells[at]|=128;
        if(--w->remaining) return WALK_MOVING;
        unsigned attr=attributes[p->cells[at]&31];
        if(!(attr&4)) w->mask=masks[attr&3];
        return WALK_ARRIVED;
    }
    if(!down) return WALK_IDLE;
    if(w->y==63) return WALK_UNSUPPORTED;
    unsigned target=p->cells[at+64];
    if(target&128) return WALK_OCCUPIED;
    unsigned attr=attributes[target&31];
    if((target&64) || attr>=128) return WALK_UNSUPPORTED;
    if((attr&3)==3 || (attr&w->mask)) return WALK_BLOCKED;
    p->cells[at]&=127;
    w->y++;
    w->remaining=16;
    return WALK_START;
}
