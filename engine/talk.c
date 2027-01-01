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
