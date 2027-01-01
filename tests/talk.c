#include "../engine/talk.h"
#include <stdio.h>

int main(int argc, char **argv){
    if(argc==2 && argv[1][0]=='s'){
        uint8_t ram[8192];
        while(fread(ram,1,sizeof ram,stdin)==sizeof ram)putchar(front_speaker(ram)+1);
        return 0;
    }
    Talk t;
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
