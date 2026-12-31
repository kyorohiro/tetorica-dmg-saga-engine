// Interpreter for the validated field data.
#include "field.h"
#include <string.h>

void field_start(const World *w, Field *s) {
    *s=(Field){.map=w->map,.x=w->x,.y=w->y,.facing=w->facing,.script=NO_SCRIPT,.rng=42};
    s->medicine=w->combat?w->combat[10]:0;
    s->visits[s->map]=1;
}

/* Weapon bonuses follow the reward byte, indexed by one-based item slot. */
static int bonus(const World *w,int slot){
    return slot && w->combat ? w->combat[REWARD_OFFSET+slot] : 0;
}
static int defense(const World *w,int slot){
    return slot && w->combat ? w->combat[REWARD_OFFSET+16+slot] : 0;
}
static const unsigned char *enemy(const World *w,int id) {
    return w->combat+12+18*id;
}
static int recovery(const World *w,const Field *s,int side){
    int hp=side?s->partner_hp:s->enemy;
    if(!hp || (s->recovered&(1<<side))) return 0;
    int id=side?s->partner-1:s->foe;
    const unsigned char *rule=w->combat+RECOVERY_OFFSET+2*id;
    return hp*100<=enemy(w,id)[0]*rule[0]?rule[1]:0;
}
static bool counters(const World *w,const Field *s,bool right,bool ally){
    const unsigned char *e=enemy(w,right?s->partner-1:s->foe);
    int flags=e[3+2*((s->turn-1)%e[1])];
    bool hit_ally=!s->hp || (s->ally_hp && (flags&2));
    return (flags&1) && hit_ally==ally;
}
static void tick_poison(int *hp,int *remaining,bool hit){
    if(*remaining && *hp) --*hp;
    if(!*hp) *remaining=0;
    else if(hit) *remaining=2;
    else if(*remaining) --*remaining;
}
static int levels(const unsigned char *steps,int xp){
    int n=0;
    while(n<8 && steps[n] && xp>=steps[n]) n++;
    return n;
}
static int gains(const unsigned char *c,const Field *s){
    if(!c[XP_OFFSET]) return field_enabled(s,c[6])?1:0;
    return levels(c+XP_OFFSET,s->xp);
}
static int ally_stat(const unsigned char *c,const Field *s,bool attack){
    int base=attack?c[3]:c[9];
    return base+levels(c+ALLY_OFFSET+2,s->ally_xp)*c[ALLY_OFFSET+attack];
}
static void battle(const World *w,Field *s,int id) {
    const unsigned char *c=w->combat;
    s->foe=id;
    s->poison=s->ally_poison=s->recovered=0;
    s->target=s->ally_target=false;
    s->partner=s->script==NO_SCRIPT?c[PARTNER_OFFSET+s->map]:0;
    s->partner_hp=s->partner?enemy(w,s->partner-1)[0]:0;
    s->hp=c[0]+gains(c,s)*c[7];
    s->hp-=s->wounds;
    if(s->hp<1) s->hp=1;
    s->enemy=enemy(w,id)[0];
    s->turn=1;
    s->skill_selected=s->skill_spent=s->ally_selected=s->ally_spent=false;
    s->guard=s->ally_guard=s->select_ally=false;
    s->heal=0;
    s->stock=s->medicine;
    s->ally_hp=field_enabled(s,c[2])?ally_stat(c,s,false):0;
}

static void give(const World *w, Field *s, int id){
    if(s->items & (1u<<id)) return;
    if(!s->armor && defense(w,id+1)) s->armor=id+1;
    if(!s->equipped && bonus(w,id+1)) s->equipped=id+1;
    s->items |= 1u<<id;
}

static void execute(const World *w, Field *s) {
    int pc=s->pc, next=pc+1;
    Instruction i=w->scripts[s->script][pc];
    switch(i.op) {
    case HAS:     if (s->items & (1u<<i.a)) next=i.b; break;
    case IF_FLAG: if (s->flags & (1u<<i.a)) next=i.b; break;
    case GIVE: give(w,s,i.a); break;
    case BUY:
        while(w->scripts[s->script][next].op==GOODS) next++;
        s->service=3+i.a; s->price=i.b; break;
    case GOODS: break; /* data rows, never a branch target */
    case SET: s->flags |= 1u<<i.a; break;
    case SAY: s->dialogue=true; break;
    case WARP:
        s->phase=s->away=s->moved=0;
        memset(s->look,0,sizeof s->look);
        s->map=i.a;
        s->x=i.b;
        s->y=i.c;
        s->visits[i.a]++;
        break;
    case INN: case SHOP: s->service=i.op==INN?1:2; s->price=i.a; break;
    case BATTLE: battle(w,s,i.a); break;
    case CLEAR: s->cleared=true; next=-1; break;
    case END: next=-1; break;
    }
    if (s->count<TRACE_SIZE) s->count++;
    memmove(s->trace+1,s->trace,(s->count-1)*sizeof(Trace));
    s->trace[0]=(Trace){s->script,pc,next};
    if (next<0) s->script=NO_SCRIPT;
    s->pc=next;
}

void field_offset(Actor a,int away,int *x,int *y){
    int dir=a.walk-1;
    *x=a.x+(away ? (dir==RIGHT)-(dir==LEFT) : 0);
    *y=a.y+(away ? (dir==DOWN)-(dir==UP) : 0);
}

static void advance_town(const Map *m,Field *s){
    int walkers=0;
    for(int i=0;i<m->count;i++) walkers|=m->actors[i].walk;
    if(!walkers || (s->phase^=1)) return;
    for(int i=0;i<m->count;i++){
        Actor a=m->actors[i];
        if(!a.walk) continue;
        int bit=1<<i,x,y;
        field_offset(a,!(s->away&bit),&x,&y);
        if(x==s->x && y==s->y) continue;
        s->look[i]=s->away&bit ? 1+((a.walk-1)^1) : a.walk;
        s->away^=bit;
        s->moved|=bit;
    }
}

static void interact(const World *w, Field *s, enum Key key) {
    static const int dx[]={0,0,-1,1}, dy[]={-1,1,0,0};
    const Map *m=&w->maps[s->map];
    if (key!=ACTION) s->facing=key;
    int x=s->x+dx[s->facing], y=s->y+dy[s->facing];
    for(int i=0;i<m->count;i++) {
        int nx,ny;
        field_offset(m->actors[i],s->away&(1<<i),&nx,&ny);
        if(x!=nx || y!=ny) continue;
        if (key==ACTION) {
            if(!m->actors[i].kind) s->look[i]=1+(s->facing^1);
            s->script=m->actors[i].script;
            s->pc=0;
        }
        return;
    }
    if (key==ACTION || x<0 || y<0 || x>=m->width || y>=m->height) return;
    char t=m->rows[y][x];
    if (t=='<' || t=='>' || t=='^' || t=='v') {
        s->script=t=='<'?m->left:t=='>'?m->right:t=='^'?m->up:m->down;
        s->pc=0;
    } else if (strchr(".:f",t) || (t=='=' && field_bridge(w,s))) {
        s->x=x;
        s->y=y;
        advance_town(m,s);
        if(t=='f' && w->combat){
            const unsigned char *entry=w->combat+ENCOUNTER_OFFSET+2*s->map;
            if(entry[1]){
                s->rng=(25173u*s->rng+13849u)&65535u;
                if(s->rng*100u<entry[1]*65536u) battle(w,s,entry[0]);
            }
        }
    }
}

void field_input(const World *w, Field *s, enum Key key) {
    s->moved=0;
    if(s->cleared) return;
    if(key>=REMOVE_ARMOR && key<=EQUIP_LAST){
        if(s->paused || s->turn || s->script!=NO_SCRIPT) return;
        if(key==REMOVE_ARMOR){ s->armor=0; return; }
        int slot=key-UNEQUIP;
        if(slot && defense(w,slot) && (s->items & (1u<<(slot-1)))) s->armor=slot;
        if(!slot || (bonus(w,slot) && (s->items & (1u<<(slot-1))))) s->equipped=slot;
        return;
    }
    if(key==HERB){
        if(!s->paused && !s->turn && s->script==NO_SCRIPT && s->medicine && s->wounds && w->combat && w->combat[11]){
            s->wounds-=w->combat[11];
            if(s->wounds<0) s->wounds=0;
            s->medicine--;
        }
        return;
    }
    if(s->service){
        if(key==PAUSE) s->paused=!s->paused;
        if(s->paused) return;
        if(!s->receipt && s->service>=3 && (key==UP || key==DOWN)){
            int first=s->trace[0].pc, end=s->pc;
            const Instruction *rows=w->scripts[s->script];
            if(end-first==1) return;
            for(int j=first;j<end;j++) if(rows[j].a==s->service-3){
                int k=key==UP?(j==first?end-1:j-1):(j+1==end?first:j+1);
                s->service=3+rows[k].a;
                s->price=rows[k].b;
                s->choice=0;
                break;
            }
            return;
        }
        if(!s->receipt && (key==LEFT || key==RIGHT)) s->choice=key==LEFT;
        if(key!=ACTION) return;
        if(!s->receipt && s->choice){
            bool inn=s->service==1;
            int item=s->service-3;
            if(item>=0 ? (s->items & (1u<<item)) : inn?!s->wounds:s->medicine>=255) s->receipt=3;
            else if(s->gold<s->price) s->receipt=2;
            else {
                s->gold-=s->price;
                if(inn) s->wounds=0;
                else if(item>=0) give(w,s,item);
                else s->medicine++;
                s->receipt=1;
            }
            return;
        }
        s->service=s->price=s->choice=s->receipt=0;
    } else if(s->turn){
        if(key==PAUSE) { s->paused=!s->paused; return; }
        if(s->paused) return;
        if(!s->hp && !s->ally_hp){
            if(key==ACTION){
                s->medicine=s->stock;
                battle(w,s,s->foe);
            }
            return;
        }
        const unsigned char *c=w->combat;
        int *target=s->target?&s->partner_hp:&s->enemy;
        if(key==TARGET){
            bool *slot=s->select_ally?&s->ally_target:&s->target;
            if(!(s->select_ally && s->ally_selected) && s->enemy && s->partner_hp) *slot=!*slot;
            return;
        }
        const int skill=s->equipped?c[SKILL_OFFSET+s->equipped-1]:0;
        int max_hp=c[0]+gains(c,s)*c[7];
        if(key!=ACTION){
            int actor=s->select_ally?2:1;
            bool *guard=s->select_ally?&s->ally_guard:&s->guard;
            bool *selected=s->select_ally?&s->ally_selected:&s->skill_selected;
            if(key==SKILL && (s->select_ally?(c[SPARK_OFFSET] && !s->ally_spent):(skill && !s->skill_spent))){
                *selected=!*selected;
                *guard=false;
                if(s->heal==actor) s->heal=0;
                return;
            }
            if(key==UP && s->hp && s->ally_hp) s->select_ally=!s->select_ally;
            bool legacy=!c[10] && !(c[9] && field_enabled(s,c[2]));
            if(key==DOWN && c[10]){
                if(s->medicine && (!s->heal || s->heal==actor) &&
                   (actor==2?s->ally_hp<ally_stat(c,s,false):s->hp<max_hp)){
                    *selected=false;
                    s->heal=actor;
                    *guard=false;
                }
            } else if(key==LEFT || key==RIGHT || (legacy && (key==UP || key==DOWN))){
                *selected=false;
                if(s->heal==actor) s->heal=0;
                *guard=key==RIGHT || key==DOWN;
            }
            return;
        }
        int heals[2]={recovery(w,s,0),recovery(w,s,1)};
        int *assist=c[9]?(s->ally_target?&s->partner_hp:&s->enemy):target;
        if(s->heal){
            int *hp=s->heal==2?&s->ally_hp:&s->hp;
            int cap=s->heal==2?ally_stat(c,s,false):max_hp;
            *hp+=c[11];
            if(*hp>cap) *hp=cap;
            if(s->heal==2) s->ally_poison=0;
            else s->poison=0;
            s->medicine--;
        }
        if(s->ally_selected){
            int damage=2*ally_stat(c,s,true);
            s->ally_spent=true;
            s->ally_selected=false;
            s->enemy-=damage;
            s->partner_hp-=damage;
        } else if(field_enabled(s,c[2]) && (!c[9] || s->ally_hp) && s->heal!=2 &&
           (!s->ally_guard || (!heals[s->ally_target] && counters(w,s,s->ally_target,true)))) *assist-=ally_stat(c,s,true);
        int use=s->skill_selected?skill:0;
        if(use) s->skill_spent=true;
        s->skill_selected=false;
        if(s->hp && s->heal!=1 && (!s->guard || (!heals[s->target] && counters(w,s,s->target,false)))){
            int attack=c[1]+bonus(w,s->equipped)+gains(c,s)*c[8];
            *target-=attack*(use==2?2:1);
        }
        s->heal=0;
        if(s->enemy<0) s->enemy=0;
        if(s->partner_hp<0) s->partner_hp=0;
        if(s->enemy || s->partner_hp){
            if(!s->enemy || !s->partner_hp) s->target=s->ally_target=!s->enemy;
            bool parry=use==1,poison[2]={false,false};
            for(int i=0;i<2 && (s->hp || s->ally_hp);i++){
                if(!(i?s->partner_hp:s->enemy)) continue;
                const unsigned char *attacker=enemy(w,i?s->partner-1:s->foe);
                if(heals[i]){
                    int *hp=i?&s->partner_hp:&s->enemy;
                    *hp+=heals[i];
                    if(*hp>attacker[0]) *hp=attacker[0];
                    s->recovered|=1<<i;
                    continue;
                }
                const unsigned char *strike=attacker+2+2*((s->turn-1)%attacker[1]);
                bool hit_ally=!s->hp || (s->ally_hp && (strike[1]&2));
                if(hit_ally?s->ally_guard:s->guard) continue;
                if(!hit_ally && parry){ parry=false; continue; }
                int *hp=hit_ally?&s->ally_hp:&s->hp;
                if(strike[1]&4) poison[hit_ally]=true;
                int damage=strike[0]-(hit_ally?0:defense(w,s->armor));
                *hp-=damage>0?damage:1;
                if(*hp<0) *hp=0;
            }
            tick_poison(&s->hp,&s->poison,poison[0]);
            tick_poison(&s->ally_hp,&s->ally_poison,poison[1]);
            if(!s->hp || !s->ally_hp) s->select_ally=s->ally_hp>0;
            s->turn++;
            return;
        }
        int drop=c[DROP_OFFSET+s->foe];
        if(drop) give(w,s,drop-1);
        if(c[ALLY_OFFSET] && field_enabled(s,c[2])){
            s->ally_xp+=c[XP_OFFSET+8+s->foe];
            if(s->ally_xp>9999) s->ally_xp=9999;
        }
        s->xp+=c[XP_OFFSET+8+s->foe];
        if(s->xp>9999) s->xp=9999;
        int reward=c[GOLD_OFFSET+s->foe];
        if(reward){
            s->gold+=reward;
            if(s->gold>9999) s->gold=9999;
            s->wounds=max_hp-(s->hp?s->hp:1);
        }
        s->poison=s->ally_poison=s->recovered=0;
        s->partner=0;
        s->target=s->ally_target=false;
        s->skill_spent=s->ally_spent=false;
        s->foe=s->enemy=s->hp=s->turn=s->ally_hp=s->stock=0;
        s->guard=s->select_ally=s->ally_guard=false;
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
    while (s->script!=NO_SCRIPT && !s->paused && !s->service && !s->turn && !s->dialogue) execute(w,s);
}
