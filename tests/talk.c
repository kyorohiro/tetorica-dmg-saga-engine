#include "../engine/talk.h"
#include <stdio.h>

int main(void){
    Talk t;
    int n=getchar(),speed=getchar(),mask=getchar(),key;
    if(mask==EOF || !talk_start(&t,n))return 1;
    while((key=getchar())!=EOF)putchar(talk_frame(&t,key,speed,mask));
    return 0;
}
