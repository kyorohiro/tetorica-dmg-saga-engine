#include "../engine/talk.h"
#include <string.h>
#include <stdio.h>

int main(int argc, char **argv){
    if(argc==2 && argv[1][0]=='Z'){
        int counter;
        while((counter=getchar())!=EOF){
            NorthExitFrame v;
            for(unsigned route=NORTH_OUT;route<=NORTH_REUSE;route++)
            for(unsigned i=0;north_exit_frame(route,i,counter,&v);i++){
                putchar(v.palette);putchar(v.page);putchar(v.dma);
                putchar(v.destination);putchar(v.npcs);
            }
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='X'){
        uint8_t dest[2048],a[11];
        if(fread(dest,1,sizeof dest,stdin)!=sizeof dest)return 1;
        while(fread(a,1,sizeof a,stdin)==sizeof a){
            FieldPosition p={a[0]+256*a[1],a[2],a[3],a[4],{a[5],a[6],a[7],a[8]},0};
            int ok=field_transfer(&p,a[9],a[10],dest);
            putchar(ok);
            if(!ok)continue;
            FieldCamera c=field_camera(p.x,p.y);
            putchar(p.address&255);putchar(p.address>>8);
            putchar(p.x);putchar(p.y);putchar(p.direction);
            putchar(c.x);putchar(c.y);putchar(p.skip_terrain_load);
            if(fwrite(p.saved,1,4,stdout)!=4)return 1;
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='C'){
        uint8_t terrain[4096],bg[1024];
        int x=getchar(),y=getchar(),step;
        if(y==EOF||fread(terrain,1,sizeof terrain,stdin)!=sizeof terrain)return 1;
        FieldCamera c=field_camera(x,y);
        for(unsigned i=0;i<1024;i++)bg[i]=255;
        if(!place_background(bg,terrain,c.x,c.y,0,0,0))return 1;
        while((step=getchar())!=EOF){
            if(!advance_camera(&c,step,bg,terrain,0))return 1;
            putchar(c.x);putchar(c.y);putchar(c.direction);
            putchar(c.offset&255);putchar(c.offset>>8);
            putchar(c.scy);putchar(c.scx);putchar(c.lcd_y);putchar(c.lcd_x);
            if(fwrite(bg,1,sizeof bg,stdout)!=sizeof bg)return 1;
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='B'){
        uint8_t terrain[4096],bg[1024],args[6];
        if(fread(terrain,1,sizeof terrain,stdin)!=sizeof terrain)return 1;
        while(fread(args,1,sizeof args,stdin)==sizeof args){
            if(fread(bg,1,sizeof bg,stdin)!=sizeof bg)return 1;
            if(!place_background(bg,terrain,args[0],args[1],args[2]+256*args[3],args[4],args[5]))return 1;
            if(fwrite(bg,1,sizeof bg,stdout)!=sizeof bg)return 1;
        }
        return 0;
    }
    if(argc==2 && !strcmp(argv[1],"terrain-menu")){
        uint8_t vram[8192];
        int restore;
        while((restore=getchar())!=EOF){
            if(fread(vram,1,sizeof vram,stdin)!=sizeof vram)return 1;
            transfer_menu_terrain(vram,restore);
            if(fwrite(vram,1,sizeof vram,stdout)!=sizeof vram)return 1;
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='G'){
        uint8_t lists[2048],bank[16384],tiles[2048],args[2];
        if(fread(lists,1,sizeof lists,stdin)!=sizeof lists ||
           fread(bank,1,sizeof bank,stdin)!=sizeof bank)return 1;
        while(fread(args,1,2,stdin)==2){
            if(!terrain_tiles(args[0],lists,bank,tiles))return 1;
            unsigned cursor=0;
            for(unsigned i=0;i<args[1];i++){
                int speed=getchar();
                if(speed==EOF)return 1;
                cursor=animate_terrain_row(tiles+1920,cursor,speed);
            }
            putchar(cursor);
            if(fwrite(tiles,1,sizeof tiles,stdout)!=sizeof tiles)return 1;
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='N'){
        uint8_t banks[32768],vram[2048],args[8];
        if(fread(banks,1,sizeof banks,stdin)!=sizeof banks)return 1;
        while(fread(args,1,sizeof args,stdin)==sizeof args){
            if(fread(vram,1,sizeof vram,stdin)!=sizeof vram)return 1;
            if(args[0])shared_tiles(banks,vram);
            putchar(npc_tiles(args+2,args[1],banks,vram));
            if(fwrite(vram,1,sizeof vram,stdout)!=sizeof vram)return 1;
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='L'){
        uint8_t party[161],images[256],tiles[16384],vram[256];
        if(fread(images,1,sizeof images,stdin)!=sizeof images ||
           fread(tiles,1,sizeof tiles,stdin)!=sizeof tiles)return 1;
        while(fread(party,1,sizeof party,stdin)==sizeof party){
            int slot=leader_tiles(party,images,tiles,vram);
            putchar(slot+1);
            if(slot>=0 && fwrite(vram,1,256,stdout)!=256)return 1;
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='b'){
        uint8_t ram[8192],bank[1024],args[5];
        if(fread(bank,1,sizeof bank,stdin)!=sizeof bank)return 1;
        while(fread(args,1,sizeof args,stdin)==sizeof args){
            if(fread(ram,1,sizeof ram,stdin)!=sizeof ram)return 1;
            if((args[0]&2) && !leader_render(ram,bank))return 1;
            if(args[0]&1){
                npc_render(ram,bank);
                npc_scroll(ram,args[1],args[2]);
            }
            ram[0x7de]=args[3];
            unsigned page=prepare_sprite_page(ram,args[4]);
            putchar(page);
            putchar(ram[0x4ff]);
            if(fwrite(ram+(page-0xc0)*256,1,160,stdout)!=160)return 1;
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='r' && argv[1][1]=='e'){
        uint8_t ram[8192],bank[1024];
        if(fread(bank,1,sizeof bank,stdin)!=sizeof bank)return 1;
        while(fread(ram,1,sizeof ram,stdin)==sizeof ram){
            npc_render(ram,bank);
            if(fwrite(ram,1,512,stdout)!=512)return 1;
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='p'){
        uint8_t ram[8192],scroll[2];
        while(fread(scroll,1,2,stdin)==2){
            if(fread(ram,1,sizeof ram,stdin)!=sizeof ram)return 1;
            npc_scroll(ram,scroll[0],scroll[1]);
            if(fwrite(ram,1,512,stdout)!=512)return 1;
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='o'){
        uint8_t ram[8192];
        NpcSprite rows[16];
        while(fread(ram,1,sizeof ram,stdin)==sizeof ram){
            unsigned n=npc_sprites(ram,rows);
            putchar(ram[0x47f]);
            for(int i=0;i<16;i++)putchar(ram[0x607+16*i]);
            putchar(n);
            for(unsigned i=0;i<n;i++){
                putchar(rows[i].slot); putchar(rows[i].offset);
                putchar(rows[i].x); putchar(rows[i].y);
            }
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='i'){
        uint8_t ram[8192],cells[4096],terrain[4096],attr[32];
        NpcPlacement actors[16];
        int div=getchar(),count=getchar();
        if(count<0 || count>16 || fread(actors,sizeof *actors,count,stdin)!=(size_t)count ||
           fread(cells,1,4096,stdin)!=4096 || fread(terrain,1,4096,stdin)!=4096 ||
           fread(attr,1,32,stdin)!=32 || !npc_opening(ram,div,cells,terrain,attr,actors,count))return 1;
        return fwrite(ram,1,sizeof ram,stdout)!=sizeof ram;
    }
    if(argc==2 && argv[1][0]=='s'){
        uint8_t ram[8192];
        while(fread(ram,1,sizeof ram,stdin)==sizeof ram)putchar(front_speaker(ram)+1);
        return 0;
    }
    if(argc==2 && argv[1][0]=='d'){
        uint8_t ram[8192],table[256];
        if(fread(table,1,sizeof table,stdin)!=sizeof table)return 1;
        while(fread(ram,1,sizeof ram,stdin)==sizeof ram){
            int dir;
            putchar(npc_draw(ram,table,&dir)+1);
            putchar(dir+1);
            putchar(ram[0xa1]);putchar(ram[0xa0]);
            fwrite(ram+0xc0,1,16,stdout);
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='m'){
        uint8_t ram[8192];
        int slot,dir;
        while((slot=getchar())!=EOF){
            dir=getchar();
            if(slot>=16 || dir>=4 || fread(ram,1,sizeof ram,stdin)!=sizeof ram)return 1;
            enum NpcDecision decision=npc_request(ram,slot,dir);
            putchar(decision);
            fwrite(ram+0x600+16*slot,1,12,stdout);
            if(decision==NPC_ACCEPTED && !npc_begin(ram,slot))return 1;
            fwrite(ram+0x600+16*slot,1,12,stdout);
            fwrite(ram+0x1000,1,4096,stdout);
        }
        return 0;
    }
    if(argc==2 && argv[1][0]=='f'){
        uint8_t ram[8192],table[256];
        int lo=getchar(),hi=getchar();
        if(hi<0 || fread(table,1,256,stdin)!=256 || fread(ram,1,sizeof ram,stdin)!=sizeof ram)return 1;
        Talk talk;
        OpeningInput input={.previous=1,.filtered=1};
        int dialog=argv[1][1]=='t';
        if(dialog){
            int slot=getchar(),length=getchar();
            if(slot<0 || slot>=16 || length<=0 || !talk_start(&talk,length))return 1;
            npc_face_speaker(ram,slot);
        }
        for(int i=0;i<lo+256*hi;i++){
            if(dialog){
                int raw=getchar();
                if(raw<0)return 1;
                uint8_t keys=opening_input_sample(&input,raw);
                if(i==1)opening_window(ram);
                if(i)talk_frame(&talk,keys,6,0);
            }
            if(!dialog || !i || talk.phase==FIELD)npc_frame(ram,table);
            fwrite(ram+0xa0,1,2,stdout);
            fwrite(ram+0xc0,1,16,stdout);
            fwrite(ram+0x600,1,256,stdout);
            fwrite(ram+0x1000,1,4096,stdout);
        }
        return 0;
    }
    Talk t;
    if(argc==2 && argv[1][0]=='w'){
        uint8_t seed[5];
        NpcStep w;
        OpeningInput in={.previous=1,.filtered=1};
        if(fread(seed,1,5,stdin)!=5 || !talk_start(&t,seed[4]) ||
           !npc_step_init(&w,seed[0],seed[1],(int8_t)seed[2],(int8_t)seed[3]))return 1;
        int raw,first=1;
        while((raw=getchar())!=EOF){
            uint8_t keys=opening_input_sample(&in,raw);
            if(!first)talk_frame(&t,keys,6,0);
            npc_step_frame(&w,!first && t.phase!=FIELD);
            first=0;
            putchar(w.x);putchar(w.y);putchar(w.dx);putchar(w.dy);
            putchar(w.target_x);putchar(w.target_y);putchar(t.phase!=FIELD);
        }
        return 0;
    }
    int n=getchar(),speed=getchar(),mask=getchar(),key;
    if(mask==EOF || !talk_start(&t,n))return 1;
    OpeningInput input;
    opening_input_init(&input);
    int active=argc==1;
    while((key=getchar())!=EOF){
        if(argc>1)key=opening_input_sample(&input,key);
        if(active)putchar(talk_frame(&t,key,speed,mask));
        else{
            active=opening_talk_request(&input,key);
            putchar(active?32:0);
        }
    }
    return 0;
}
