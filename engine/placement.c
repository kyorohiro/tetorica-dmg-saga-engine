#include "placement.h"
#include <stdlib.h>

static int inside(int x,int y) {
    return x>=0 && x<64 && y>=0 && y<64;
}
static void plot(Placement *p,int x,int y,uint8_t tile) {
    if(inside(x,y)) p->cells[y*64+x]=tile;
}

int placement_draw(Placement *p,unsigned op,int x,int y,uint8_t a,uint8_t b,
                   const uint8_t *arc,size_t pairs) {
    if(!inside(x,y)) return 0;
    int u=p->x,v=p->y;
    switch(op) {
    case 1: plot(p,x,y,a); break;
    case 2: p->x=x; p->y=y; break;
    case 4:
        for(int j=0;j<=abs(y-v);j++)
            for(int i=0;i<=abs(x-u);i++)
                plot(p,(x<u?x:u)+i,(y<v?y:v)+j,((i+j)&1)?b:a);
        break;
    case 5:
        if(!arc || !pairs || abs(x-u)+abs(y-v)>=8) return 0;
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
