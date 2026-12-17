// Forward an XInput controller to a distinct X360 target, without modifying any game.
#define NOMINMAX
#define VIGEM_DYNAMIC
#include <windows.h>
#include <Xinput.h>
#define DIRECTINPUT_VERSION 0x0800
#include <dinput.h>
#pragma comment(lib,"dinput8.lib")
#pragma comment(lib,"dxguid.lib")
#pragma comment(lib,"user32.lib")
#include <setupapi.h>
#include <cfgmgr32.h>
#pragma comment(lib,"setupapi.lib")
#pragma comment(lib,"cfgmgr32.lib")
#include <ViGEm/Client.h>
#include <cmath>
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <string>
#include <set>
#include "verify-pad.h"
struct Settings {int bits=0,zone=0;double exponent=1;};
static double norm(SHORT a){ return a/(a<0?32768.:32767.); }
static SHORT axis(double a,int bits){
    if(bits){
        int n=(1<<(bits-1))-(a>=0);
        a=std::round(a*n)/n;
    }
    return SHORT(std::round(a*(a<0?32768.:32767.)));
}
static void correct(SHORT& x, SHORT& y, Settings c){
    double a=norm(x), b=-norm(y), r=std::hypot(a,b), z=c.zone*.01;
    if(r<=z){x=y=0;return;}
    double k=r>=1?1:std::pow((r-z)/(1-z),c.exponent)/r;
    x=axis(a*k,c.bits);
    // Positive Y points up in XInput and down in the Gamepad API.
    if(c.bits){
        double v=b*k;
        int n=(1<<(c.bits-1))-(v>=0);
        y=axis(-std::round(v*n)/n,0);
    }else y=axis(-b*k,0);
}
static DWORD physical=0;
static void CALLBACK rumble(PVIGEM_CLIENT,PVIGEM_TARGET,UCHAR largeMotor,UCHAR smallMotor,UCHAR,LPVOID){
    XINPUT_VIBRATION v{WORD(largeMotor*257),WORD(smallMotor*257)};
    XInputSetState(physical,&v);
}
static bool config(std::string& line,Settings& l,Settings& r,unsigned& revision){
    HANDLE pipe=GetStdHandle(STD_INPUT_HANDLE);
    DWORD count=0;
    if(!PeekNamedPipe(pipe,nullptr,0,nullptr,&count,nullptr))return false;
    if(!count)return true;
    char data[256];DWORD read=0;
    if(!ReadFile(pipe,data,std::min<DWORD>(sizeof(data),count),&read,nullptr))return false;
    line.append(data,read);
    size_t i;
    while((i=line.find('\n'))!=std::string::npos){
        auto cmd=line.substr(0,i);line.erase(0,i+1);
        if(sscanf_s(cmd.c_str(),"%d %d %lf %d %d %lf %u",&l.bits,&l.zone,&l.exponent,&r.bits,&r.zone,&r.exponent,&revision)!=7)return false;
        for(auto c:{l,r})if((c.bits&&(c.bits<8||c.bits>12))||c.zone<0||c.zone>45||!(c.exponent>=.5&&c.exponent<=2))return false;
    }
    return line.size()<512;
}
static void phase(const char* name){
    printf("phase %s\n",name);fflush(stdout);
}
// Require an unambiguous source before creating a second XInput device.
static int selectSource(unsigned live,unsigned pressed){
    if(live==15)return -8;
    if(!live)return -2;
    unsigned candidates=(live&(live-1)) ? (live&pressed) : live;
    for(int i=0;i<4;i++)if(candidates==(1u<<i))return i;
    return -6;
}
static int findSource(){
    DWORD started=GetTickCount();
    bool choosing=false;
    phase("wake");
    for(;;){
        unsigned live=0,pressed=0;
        XINPUT_STATE pad{};
        for(DWORD i=0;i<4;i++){
            if(XInputGetState(i,&pad)!=ERROR_SUCCESS)continue;
            live|=1u<<i;
            if(pad.Gamepad.wButtons&XINPUT_GAMEPAD_A)pressed|=1u<<i;
        }
        int source=selectSource(live,pressed);
        if(source>=0){physical=DWORD(source);return 0;}
        if(source==-8)return 8;
        if(!choosing&&source==-6){
            phase("choose");choosing=true;started=GetTickCount();
        }
        if(GetTickCount()-started>=(choosing?10000u:3000u))return -source;
        Sleep(25);
    }
}
using ReadPad=decltype(&XInputGetState);
static unsigned connectedSlots(ReadPad readPad=XInputGetState){
    XINPUT_STATE pad{};
    unsigned mask=0;
    for(DWORD i=0;i<4;i++)if(readPad(i,&pad)==ERROR_SUCCESS)mask|=1u<<i;
    return mask;
}
// Run in pad-check.exe, outside the HidHide exception for the physical reader.
struct GameDevices {
    IDirectInput8W* api;
    unsigned count;
    bool list;
    std::set<std::wstring> paths;
};
static BOOL CALLBACK countPad(const DIDEVICEINSTANCEW* item,void* context){
    auto& devices=*static_cast<GameDevices*>(context);
    IDirectInputDevice8W* pad=nullptr;
    HRESULT result=devices.api->CreateDevice(item->guidInstance,&pad,nullptr);
    // EnumDevices may still list a removed or cloaked HID. An unknown
    // error is not proof of isolation, so keep counting ambiguous entries.
    if(result==DIERR_DEVICENOTREG || result==E_ACCESSDENIED || result==DIERR_NOTFOUND)return DIENUM_CONTINUE;
    if(SUCCEEDED(result)){
        DIPROPGUIDANDPATH prop{};
        prop.diph.dwSize=sizeof(prop);
        prop.diph.dwHeaderSize=sizeof(prop.diph);
        prop.diph.dwHow=DIPH_DEVICE;
        HRESULT got=pad->GetProperty(DIPROP_GUIDANDPATH,&prop.diph);
        pad->Release();
        if(SUCCEEDED(got) && prop.wszPath[0] && !_wcsnicmp(prop.wszPath,L"\\\\?\\HID#",8)){
            HANDLE h=CreateFileW(prop.wszPath,GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE,
                                 nullptr,OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,nullptr);
            if(h==INVALID_HANDLE_VALUE){
                DWORD error=GetLastError();
                if(error==ERROR_ACCESS_DENIED || error==ERROR_FILE_NOT_FOUND || error==ERROR_DEVICE_NOT_CONNECTED)
                    return DIENUM_CONTINUE;
            }else CloseHandle(h);
            std::wstring id=prop.wszPath+4;
            auto cut=id.find(L"#{");
            if(cut!=std::wstring::npos){
                id.resize(cut);
                std::replace(id.begin(),id.end(),L'#',L'\\');
                CharUpperBuffW(id.data(),DWORD(id.size()));
                if(!devices.paths.insert(id).second)return DIENUM_CONTINUE;
                if(devices.list)printf("%ls\n",id.c_str());
            }
        }
    }
    ++devices.count;
    return DIENUM_CONTINUE;
}
static int visible(bool list=false){
    GameDevices devices{};
    devices.list=list;
    if(FAILED(DirectInput8Create(GetModuleHandleW(nullptr),DIRECTINPUT_VERSION,IID_IDirectInput8W,
                                reinterpret_cast<void**>(&devices.api),nullptr)))return 11;
    HRESULT result=devices.api->EnumDevices(DI8DEVCLASS_GAMECTRL,countPad,&devices,DIEDFL_ATTACHEDONLY);
    devices.api->Release();
    if(FAILED(result))return 11;
    if(!list)printf("%u %u\n",connectedSlots(),devices.count);
    return 0;
}
// Look for Windows game usages on individual HID collections. Never select
// keyboard/mouse/vendor collections just because they share the receiver.
static bool gameCollection(HDEVINFO devices,SP_DEVINFO_DATA* info){
    for(DWORD key:{DWORD(SPDRP_HARDWAREID),DWORD(SPDRP_COMPATIBLEIDS)}){
        char ids[4096]={};
        DWORD type=0;
        if(!SetupDiGetDeviceRegistryPropertyA(devices,info,key,&type,reinterpret_cast<PBYTE>(ids),
                                              sizeof(ids)-2,nullptr)||type!=REG_MULTI_SZ)continue;
        for(const char* id=ids;*id;id+=strlen(id)+1){
            if(!_stricmp(id,"HID_DEVICE_SYSTEM_GAME")||!_stricmp(id,"HID_DEVICE_UP:0001_U:0004")||
               !_stricmp(id,"HID_DEVICE_UP:0001_U:0005"))return true;
        }
    }
    return false;
}
static int collections(){
    HDEVINFO devices=SetupDiGetClassDevsA(nullptr,"HID",nullptr,DIGCF_ALLCLASSES|DIGCF_PRESENT);
    if(devices==INVALID_HANDLE_VALUE)return 11;
    SP_DEVINFO_DATA info{};
    info.cbSize=sizeof(info);
    for(DWORD i=0;SetupDiEnumDeviceInfo(devices,i,&info);++i){
        char id[MAX_DEVICE_ID_LEN]={};
        const bool game=gameCollection(devices,&info);
        if(CM_Get_Device_IDA(info.DevInst,id,sizeof(id),0)!=CR_SUCCESS)continue;
        DEVINST node=info.DevInst;
        for(int depth=0;depth<6;++depth){
            DEVINST up;
            char parent[MAX_DEVICE_ID_LEN]={};
            if(CM_Get_Parent(&up,node,0)!=CR_SUCCESS||CM_Get_Device_IDA(up,parent,sizeof(parent),0)!=CR_SUCCESS)break;
            node=up;
            if(_strnicmp(parent,"USB\\VID_",8))continue;
            printf("%s\t%s\t%s\n",id,parent,game?"game":"hid");
            if(!strstr(parent,"&MI_"))break;
        }
    }
    SetupDiDestroyDeviceInfoList(devices);
    return 0;
}
// Pair each live XUSB function with its actual Windows parent, never a guessed MI number.
static int interfaces(){
    HDEVINFO devices=SetupDiGetClassDevsA(nullptr,"USB",nullptr,DIGCF_ALLCLASSES|DIGCF_PRESENT);
    if(devices==INVALID_HANDLE_VALUE)return 11;
    SP_DEVINFO_DATA info{};
    info.cbSize=sizeof(info);
    for(DWORD i=0;SetupDiEnumDeviceInfo(devices,i,&info);++i){
        char service[256]={},id[MAX_DEVICE_ID_LEN]={},parent[MAX_DEVICE_ID_LEN]={};
        DEVINST up;
        if(!SetupDiGetDeviceRegistryPropertyA(devices,&info,SPDRP_SERVICE,nullptr,
            reinterpret_cast<PBYTE>(service),sizeof(service)-1,nullptr)||_strnicmp(service,"xusb",4))continue;
        if(CM_Get_Device_IDA(info.DevInst,id,sizeof(id),0)!=CR_SUCCESS)continue;
        if(CM_Get_Parent(&up,info.DevInst,0)==CR_SUCCESS)CM_Get_Device_IDA(up,parent,sizeof(parent),0);
        printf("%s\t%s\n",id,parent);
    }
    SetupDiDestroyDeviceInfoList(devices);
    return 0;
}
int main(int argc,char** argv){
    if(argc==2 && !strcmp(argv[1],"--direct"))return visible(true);
    if(argc==2 && !strcmp(argv[1],"--visible"))return visible();
    if(argc==2 && !strcmp(argv[1],"--interfaces")){
        int result=interfaces();
        return result?result:collections();
    }
    if(argc==2 && !strcmp(argv[1],"--wait")){
        // No virtual target or settings changes while the receiver is asleep.
        HANDLE pipe=GetStdHandle(STD_INPUT_HANDLE);
        for(;;){
            DWORD pending=0;
            if(!PeekNamedPipe(pipe,nullptr,0,nullptr,&pending,nullptr)||pending)return 2;
            if(connectedSlots())return 0;
            Sleep(750);
        }
    }
    if(argc==2 && !strcmp(argv[1],"--probe")){
        printf("%u\n",connectedSlots());
        return 0;
    }
    if(argc==2 && !strcmp(argv[1],"--test")){
        if(!verifyPadTests())return 1;
        if(selectSource(0,0)!=-2||selectSource(4,0)!=2||selectSource(5,0)!=-6||
           selectSource(5,5)!=-6||selectSource(5,4)!=2||selectSource(15,1)!=-8)return 1;
        for(int bits=8;bits<=12;bits++){
            std::set<SHORT> xs,ys;
            for(int i=-32768;i<=32767;i++){
                SHORT x=SHORT(i),y=SHORT(i);
                correct(x,y,{bits,0,1});
                xs.insert(x);ys.insert(y);
            }
            if(xs.size()!=(1u<<bits)||ys.size()!=(1u<<bits))return 1;
        }
        SHORT x=1000,y=1200;correct(x,y,{8,10,2});
        return x||y;
    }
    XINPUT_STATE state{};
    int sourceError=findSource();
    if(sourceError)return sourceError;
    phase("driver");
    auto client=vigem_alloc();
    if(!client||!VIGEM_SUCCESS(vigem_connect(client)))return 3;
    // Take both baselines before creating the target. Never mix observations
    // from two XInput implementations during one verification sequence.
    const auto legacyModule=LoadLibraryExW(L"xinput9_1_0.dll",nullptr,LOAD_LIBRARY_SEARCH_SYSTEM32);
    const auto legacy=legacyModule?reinterpret_cast<ReadPad>(GetProcAddress(legacyModule,"XInputGetState")):nullptr;
    const unsigned legacyBefore=legacy?connectedSlots(legacy):0;
    const unsigned before=connectedSlots();
    ReadPad readOutput=XInputGetState;
    auto target=vigem_target_x360_alloc();
    if(!target||!VIGEM_SUCCESS(vigem_target_add(client,target)))return 4;
    phase("verify");
    // A driver's user index may differ from the XInput slot visible to this process.
    auto check=[&](){
        return verifyPad(before,physical,[&](int marker){
            XUSB_REPORT probe{};
            probe.sThumbLX=SHORT(marker);
            probe.sThumbRY=SHORT(-marker);
            return VIGEM_SUCCESS(vigem_target_x360_update(client,target,probe));
        },[&](int index,int marker){
            XINPUT_STATE actual{};
            if(readOutput(index,&actual)!=ERROR_SUCCESS)return -1;
            const auto& g=actual.Gamepad;
            return int(g.sThumbLX==marker && g.sThumbRY==-marker && !g.sThumbLY && !g.sThumbRX &&
                       !g.wButtons && !g.bLeftTrigger && !g.bRightTrigger);
        },[](){Sleep(25);});
    };
    int verified=check();
    if((verified==-16 || verified==-19) && legacy && legacyBefore==before){
        phase("compat");
        readOutput=legacy;
        int second=check();
        if(second!=-16 || verified!=-19)verified=second;
    }
    if(verified<0){
        vigem_target_remove(client,target);
        vigem_target_free(target);
        vigem_disconnect(client);vigem_free(client);
        return -verified;
    }
    const DWORD slot=DWORD(verified);
    bool vib=VIGEM_SUCCESS(vigem_target_x360_register_notification(client,target,rumble,nullptr));
    Settings l,r;
    std::string input;
    XUSB_REPORT previous{};
    int result=0;
    DWORD last=0;
    timeBeginPeriod(1);
    unsigned revision=0,sent=0,published=0;
    XINPUT_GAMEPAD observed{};
    while(config(input,l,r,revision)){
        if(!revision){Sleep(4);continue;}
        // Read after one polling interval, so asynchronous driver updates have
        // time to land. Never label an older packet with a new profile.
        if(sent==revision){
            XINPUT_STATE actual{};
            if(readOutput(slot,&actual)!=ERROR_SUCCESS){result=5;break;}
            const auto& a=actual.Gamepad;
            bool heartbeat=!last||GetTickCount()-last>=250;
            bool matches=a.sThumbLX==previous.sThumbLX&&a.sThumbLY==previous.sThumbLY&&
                         a.sThumbRX==previous.sThumbRX&&a.sThumbRY==previous.sThumbRY;
            if(matches&&(published!=sent||heartbeat||memcmp(&observed,&a,sizeof(a)))){
                printf("%lu %lu %u %d %d %d %d\n",physical,slot,sent,a.sThumbLX,a.sThumbLY,a.sThumbRX,a.sThumbRY);
                fflush(stdout);
                last=GetTickCount();observed=a;published=sent;
            }
        }
        if(XInputGetState(physical,&state)!=ERROR_SUCCESS){result=7;break;}
        XUSB_REPORT report{};
        static_assert(sizeof(report)==sizeof(state.Gamepad));
        memcpy(&report,&state.Gamepad,sizeof(report));
        correct(report.sThumbLX,report.sThumbLY,l);
        correct(report.sThumbRX,report.sThumbRY,r);
        if(sent!=revision||memcmp(&report,&previous,sizeof(report))){
            if(!VIGEM_SUCCESS(vigem_target_x360_update(client,target,report))){result=4;break;}
            previous=report;sent=revision;
        }
        Sleep(4);
    }
    timeEndPeriod(1);
    if(vib)vigem_target_x360_unregister_notification(target);
    rumble(nullptr,nullptr,0,0,0,nullptr);
    vigem_target_remove(client,target);
    vigem_target_free(target);
    vigem_disconnect(client);vigem_free(client);
    return result;
}
