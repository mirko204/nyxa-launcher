#pragma once
// Only accept a newly attached slot that echoes two distinct reports and neutral.
// No buttons, no triggers. These small axis probes never enter the UI counters.
template<class Write,class Read,class Pause>
static int verifyPad(unsigned before,unsigned source,Write write,Read read,Pause pause){
    if(source>=4 || !(before&(1u<<source)))return -7;
    int slot=-1;
    for(int marker:{37,-53,0}){
        if(!write(marker))return -4;
        bool matched=false;
        for(int attempt=0;attempt<(slot<0?160:40);++attempt){
            unsigned live=0;
            int candidate=-1;
            for(int i=0;i<4;i++){
                int value=read(i,marker); // negative: absent, zero: different, positive: match
                if(value<0)continue;
                live|=1u<<i;
                if(value>0 && !(before&(1u<<i)))candidate=i;
            }
            if(!(live&(1u<<source)))return -7;
            unsigned added=live&~before;
            if(added&(added-1))return -17;
            if(candidate>=0 && (slot<0 || slot==candidate)){
                slot=candidate;
                matched=true;
                break;
            }
            pause();
        }
        if(!matched)return slot<0?-16:-18;
    }
    return slot;
}
static bool verifyPadTests(){
    auto simulate=[](unsigned initial,int mode){
        int marker=0,ticks=0;
        return verifyPad(initial,0,[&](int m){marker=m;return mode!=5;},
            [&](int i,int expected){
                if(i==0)return mode==4?-1:1;
                if(i==2 && ticks>=3 && mode!=1)return int(mode==2?expected==37:expected==marker);
                if(mode==3 && i==3 && ticks>=3)return 1;
                return -1;
            },[&](){++ticks;});
    };
    return simulate(1,0)==2 && simulate(5,0)==-16 && simulate(1,1)==-16 &&
           simulate(1,2)==-18 && simulate(1,3)==-17 && simulate(1,4)==-7 && simulate(1,5)==-4;
}
