// Interpreter for the validated field data.
#include "field.h"
#include <string.h>

void field_start(const World *w, Field *s) {
    *s=(Field){.map=w->map,.x=w->x,.y=w->y,.facing=w->facing,.script=NO_SCRIPT};
    s->visits[s->map]=1;
}

static void battle(Field *s) {
    s->hp=9;
    s->enemy=12;
    s->turn=1;
    s->guard=false;
}

static void execute(const World *w, Field *s) {
    int pc=s->pc, next=pc+1;
    Instruction i=w->scripts[s->script][pc];
    switch(i.op) {
    case HAS:     if (s->items & (1u<<i.a)) next=i.b; break;
    case IF_FLAG: if (s->flags & (1u<<i.a)) next=i.b; break;
    case GIVE: s->items |= 1u<<i.a; break;
    case SET: s->flags |= 1u<<i.a; break;
    case SAY: s->dialogue=true; break;
    case WARP:
        s->map=i.a;
        s->x=i.b;
        s->y=i.c;
        s->visits[i.a]++;
        break;
    case BATTLE: battle(s); break;
    case CLEAR: s->cleared=true; next=-1; break;
    case END: next=-1; break;
    }
    if (s->count<TRACE_SIZE) s->count++;
    memmove(s->trace+1,s->trace,(s->count-1)*sizeof(Trace));
    s->trace[0]=(Trace){s->script,pc,next};
    if (next<0) s->script=NO_SCRIPT;
    s->pc=next;
}

static void interact(const World *w, Field *s, enum Key key) {
    static const int dx[]={0,0,-1,1}, dy[]={-1,1,0,0};
    const Map *m=&w->maps[s->map];
    if (key!=ACTION) s->facing=key;
    int x=s->x+dx[s->facing], y=s->y+dy[s->facing];
    for(int i=0;i<m->count;i++) {
        if(x!=m->actors[i].x || y!=m->actors[i].y) continue;
        if (key==ACTION) {
            s->script=m->actors[i].script;
            s->pc=0;
        }
        return;
    }
    if (key==ACTION || x<0 || y<0 || x>=m->width || y>=m->height) return;
    char t=m->rows[y][x];
    if (t=='<' || t=='>') {
        s->script=t=='<'?m->left:m->right;
        s->pc=0;
    } else if (strchr(".:f",t) || (t=='=' && field_bridge(w,s))) {
        s->x=x;
        s->y=y;
    }
}

void field_input(const World *w, Field *s, enum Key key) {
    if(s->cleared) return;
    if(s->enemy){
        if(key==PAUSE) { s->paused=!s->paused; return; }
        if(s->paused) return;
        if(!s->hp){
            if(key==ACTION) battle(s);
            return;
        }
        if(key!=ACTION){
            if(key==LEFT || key==UP) s->guard=false;
            if(key==RIGHT || key==DOWN) s->guard=true;
            return;
        }
        bool strong=s->turn%2==0;
        if(!s->guard || strong) s->enemy-=3;
        if(s->enemy){
            if(!s->guard) s->hp-=strong?8:2;
            if(s->hp<0) s->hp=0;
            s->turn++;
            return;
        }
        s->hp=s->turn=0;
        s->guard=false;
    } else if (key==PAUSE) s->paused=!s->paused;
    else if (key==STEP) {
        if (s->paused && s->script!=NO_SCRIPT) {
            s->dialogue=false;
            execute(w,s);
        }
        return;
    } else if (s->dialogue) {
        if (key!=ACTION || s->paused) return;
        s->dialogue=false;
    } else if (s->script==NO_SCRIPT) interact(w,s,key);
    while (s->script!=NO_SCRIPT && !s->paused && !s->enemy && !s->dialogue) execute(w,s);
}
