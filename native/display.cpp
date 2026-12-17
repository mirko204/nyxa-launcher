// Myrix display worker. No registry writes until explicit desktop confirmation.
#define NOMINMAX
#define UNICODE
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <sstream>
#include <map>
#include <set>
#include <vector>
#include <array>
#include <string>
#include "ADLX.h"
#include "IDisplays.h"
#include "IDisplaySettings.h"
using namespace adlx;
using namespace std;
bool ok(ADLX_RESULT result) { return ADLX_SUCCEEDED(result); }
struct Driver {
    HMODULE dll = LoadLibraryExW(ADLX_DLL_NAMEW, nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
    ADLXTerminate_Fn finish = nullptr;
    IADLXSystem* sys = nullptr;
    Driver() {
        if (!dll) return;
        auto init = (ADLXInitialize_Fn)GetProcAddress(dll, ADLX_INIT_FUNCTION_NAME);
        finish = (ADLXTerminate_Fn)GetProcAddress(dll, ADLX_TERMINATE_FUNCTION_NAME);
        if (!init || !finish || !ok(init(ADLX_FULL_VERSION,&sys))) sys = nullptr;
    }
    ~Driver() { if (sys) finish(); if (dll) FreeLibrary(dll); }
};
struct Device {
    wstring name, label;
    unsigned id = 2166136261u;
    bool primary=false, hdr=true, unique=true;
    void hash(const wchar_t* s) { while (*s) id=(id^*s++)*16777619u; }
};
vector<Device> devices() {
    vector<Device> out;
    UINT32 n=0,m=0;
    if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS,&n,&m)) return out;
    vector<DISPLAYCONFIG_PATH_INFO> paths(n);
    vector<DISPLAYCONFIG_MODE_INFO> modes(m);
    if(QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS,&n,paths.data(),&m,modes.data(),nullptr)) return out;
    for(unsigned i=0;i<n;++i) {
        auto &p=paths[i];
        DISPLAYCONFIG_SOURCE_DEVICE_NAME s{};
        s.header={DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,sizeof(s),p.sourceInfo.adapterId,p.sourceInfo.id};
        DISPLAYCONFIG_TARGET_DEVICE_NAME t{};
        t.header={DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME,sizeof(t),p.targetInfo.adapterId,p.targetInfo.id};
        if(DisplayConfigGetDeviceInfo(&s.header)||DisplayConfigGetDeviceInfo(&t.header)) continue;
        Device d;
        d.name=s.viewGdiDeviceName; d.label=t.monitorFriendlyDeviceName;
        d.hash(t.monitorDevicePath); d.hash(s.viewGdiDeviceName);
        DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO a{};
        a.header={DISPLAYCONFIG_DEVICE_INFO_GET_ADVANCED_COLOR_INFO,sizeof(a),p.targetInfo.adapterId,p.targetInfo.id};
        if(!DisplayConfigGetDeviceInfo(&a.header)) d.hdr=a.advancedColorEnabled;
        DEVMODEW mode{}; mode.dmSize=sizeof(mode);
        if(!EnumDisplaySettingsExW(d.name.c_str(),ENUM_CURRENT_SETTINGS,&mode,0)) continue;
        d.primary=!mode.dmPosition.x&&!mode.dmPosition.y;
        out.push_back(d);
    }
    for(auto &d:out) for(auto &o:out) if(&d!=&o && (d.label==o.label || d.name==o.name)) d.unique=false;
    return out;
}
string quote(const wstring &s) {
    ostringstream r; r<<'"';
    for(auto c:s) { char buf[10]; sprintf_s(buf,"\\u%04x",unsigned(c)); r<<buf; }
    return r.str()+'"';
}
using Mode=array<int,3>;
Mode triple(const DEVMODEW &d) {return {int(d.dmPelsWidth),int(d.dmPelsHeight),int(d.dmDisplayFrequency)};}
string show(Mode v) {return "["+to_string(v[0])+","+to_string(v[1])+","+to_string(v[2])+"]";}
using Ramp=array<array<WORD,256>,3>;
bool ramp(const Device &d,Ramp &r,bool write=false) {
    if(d.hdr) return false;
    HDC dc=CreateDCW(L"DISPLAY",d.name.c_str(),nullptr,nullptr);
    if(!dc) return false;
    BOOL valid=write?SetDeviceGammaRamp(dc,&r):GetDeviceGammaRamp(dc,&r);
    DeleteDC(dc);
    return valid!=0;
}
using Adjust=array<int,4>;
constexpr Adjust neutral={100,100,100,100};
Ramp adjusted(Ramp r,Adjust values) {
    for(int c=0;c<3;c++) for(auto &v:r[c])
        v=WORD(round(65535*pow(v/65535.,100./values[0])*values[c+1]/100.));
    return r;
}
constexpr int skip=-99999;
struct Setting {int value=skip,lo=0,hi=0,step=1;};
struct State {
    DEVMODEW mode{};
    Setting colors[5];
    int scale=skip;
    Ramp lut{};
    bool gamma=false;
    Adjust rgb=neutral;
};
struct Screen {
    Device d;
    IADLXDisplayCustomColorPtr color;
    IADLXDisplayGPUScalingPtr gpu;
    IADLXDisplayScalingModePtr scaling;
    IADLXDisplayCustomResolutionPtr custom;
    IADLXDisplayResolutionPtr created;
    bool canCreate=false;
    Screen(Driver &driver,Device device,bool single):d(device) {
        IADLXDisplayServicesPtr svc;
        IADLXDisplayListPtr list;
        if(!driver.sys||!ok(driver.sys->GetDisplaysServices(&svc))||!ok(svc->GetDisplays(&list))) return;
        IADLXDisplayPtr chosen;
        for(adlx_uint i=list->Begin();i<list->End();++i) {
            IADLXDisplayPtr item;
            if(!ok(list->At(i,&item))) continue;
            const char *name=nullptr;
            wchar_t label[256]{};
            if(ok(item->Name(&name))&&name) MultiByteToWideChar(CP_UTF8,0,name,-1,label,256);
            if((single&&list->Size()==1)||(d.unique&&!d.label.empty()&&!_wcsicmp(label,d.label.c_str()))) {
                if(chosen) return;
                chosen=item;
            }
        }
        if(!chosen) return;
        svc->GetCustomColor(chosen,&color);
        svc->GetGPUScaling(chosen,&gpu);
        svc->GetScalingMode(chosen,&scaling);
        adlx_bool yes=false;
        canCreate=ok(svc->GetCustomResolution(chosen,&custom))&&custom&&ok(custom->IsSupported(&yes))&&yes;
    }
    bool read(State &s) {
        s.mode.dmSize=sizeof(s.mode);
        if(!EnumDisplaySettingsExW(d.name.c_str(),ENUM_CURRENT_SETTINGS,&s.mode,0)) return false;
        s.gamma=ramp(d,s.lut);
        adlx_bool enabled=false,yes=false;
        ADLX_SCALE_MODE mode{};
        if(gpu&&scaling&&ok(gpu->IsSupported(&yes))&&yes&&ok(gpu->IsEnabled(&enabled))) {
            if(!enabled) s.scale=-1;
            else if(ok(scaling->GetMode(&mode))) s.scale=int(mode);
        }
        if(!color) return true;
#define READ(I,NAME) { ADLX_IntRange range{}; adlx_int v=0; \
        if(ok(color->Is##NAME##Supported(&yes))&&yes&&ok(color->Get##NAME##Range(&range))&&ok(color->Get##NAME(&v))) \
            s.colors[I]={v,range.minValue,range.maxValue,max(1,int(range.step))}; }
        READ(0,Brightness) READ(1,Contrast) READ(2,Saturation) READ(3,Hue) READ(4,Temperature)
#undef READ
        return true;
    }
    bool setColor(int i,int v) {
        if(!color) return false;
        adlx_int actual=0;
#define SET(I,NAME) case I:return ok(color->Set##NAME(v))&&ok(color->Get##NAME(&actual))&&actual==v;
        switch(i) {
            SET(0,Brightness) SET(1,Contrast) SET(2,Saturation) SET(3,Hue) SET(4,Temperature)
        }
#undef SET
        return false;
    }
    bool setScale(int mode) {
        if(!gpu||!scaling) return false;
        if(mode==-1) return ok(gpu->SetEnabled(false));
        ADLX_SCALE_MODE actual{};
        return ok(gpu->SetEnabled(true))&&ok(scaling->SetMode(ADLX_SCALE_MODE(mode)))&&
            ok(scaling->GetMode(&actual))&&int(actual)==mode;
    }
    map<Mode,DEVMODEW> modes() {
        map<Mode,DEVMODEW> result;
        DEVMODEW v{}; v.dmSize=sizeof(v);
        for(DWORD i=0;EnumDisplaySettingsExW(d.name.c_str(),i,&v,0);++i)
            if(v.dmBitsPerPel==32&&!(v.dmDisplayFlags&DM_INTERLACED)) result[triple(v)]=v;
        return result;
    }
    bool create(Mode v) {
        IADLXDisplayResolutionPtr res;
        ADLX_CustomResolution r{};
        if(!canCreate||!ok(custom->GetCurrentAppliedResolution(&res))||!ok(res->GetValue(&r))) return false;
        r.resWidth=r.detailedTiming.hDisplay=v[0];
        r.resHeight=r.detailedTiming.vDisplay=v[1];
        r.refreshRate=v[2]; r.presentation=PROGRESSIVE; r.timingStandard=CVT_RB;
        if(!ok(res->SetValue(r))||!ok(custom->CreateNewResolution(res))) return false;
        created=res;
        return true;
    }
    bool change(DEVMODEW v,DWORD flags) {
        v.dmFields=DM_PELSWIDTH|DM_PELSHEIGHT|DM_DISPLAYFREQUENCY;
        v.dmDriverExtra=0;
        auto apply=[&](DWORD f){return ChangeDisplaySettingsExW(d.name.c_str(),&v,nullptr,f,nullptr)==DISP_CHANGE_SUCCESSFUL;};
        DEVMODEW actual{}; actual.dmSize=sizeof(actual);
        return apply(CDS_TEST)&&apply(flags)&&EnumDisplaySettingsExW(d.name.c_str(),ENUM_CURRENT_SETTINGS,&actual,0)&&triple(actual)==triple(v);
    }
};

struct Trial {
    Screen screen;
    State before, current, base;
    bool changedMode=false, changedScale=false, changedRamp=false, changed[5]{};
    bool held=false, done=false;
    ULONGLONG deadline=0;
    Trial(Driver &driver,Device d,bool single):screen(driver,d,single) {}
    bool connected() {
        for(auto &d:devices()) if(d.id==screen.d.id) return true;
        return false;
    }
    bool restore(bool retain=false) {
        done=true;
        if(!connected()) return false;
        bool success=true;
        if(changedMode&&!screen.change(before.mode,CDS_FULLSCREEN)) {
            ChangeDisplaySettingsExW(screen.d.name.c_str(),nullptr,nullptr,0,nullptr);
            success=false;
        }
        if(changedScale&&!screen.setScale(before.scale)) success=false;
        for(int i=0;i<5;i++) if(changed[i]&&!screen.setColor(i,before.colors[i].value)) success=false;
        if((changedRamp||changedMode)&&before.gamma&&!ramp(screen.d,before.lut,true)) success=false;
        if(screen.created&&!retain&&!ok(screen.custom->DeleteResolution(screen.created))) success=false;
        return success;
    }
    ~Trial() { if(!done&&before.mode.dmPelsWidth) restore(); }
    string apply(Mode v,int scale,int *colors,Adjust rgb,bool allowCreate,bool reset) {
        if(scale!=skip&&scale!=current.scale) {
            if(before.scale==skip||scale< -1||scale>2) return "scale";
            changedScale=true;
            if(!screen.setScale(scale)) return "scale";
            current.scale=scale;
        }
        if(v!=triple(current.mode)) {
            auto modes=screen.modes();
            if(!modes.count(v)) {
                if(!allowCreate||screen.created||!screen.create(v)) return "custom";
                for(int n=0;n<12&&!modes.count(v);++n) { Sleep(150); modes=screen.modes(); }
            }
            if(!modes.count(v)) return "mode";
            changedMode=true;
            if(!screen.change(modes[v],CDS_FULLSCREEN)) return "mode";
            current.mode=modes[v];
        }
        for(int i=0;i<5;i++) {
            auto &s=current.colors[i]; int x=colors[i];
            if(x==skip||x==s.value) continue;
            if(s.value==skip||x<s.lo||x>s.hi) return "color";
            changed[i]=true;
            if(!screen.setColor(i,x)) return "color";
            s.value=x;
        }
        if(rgb!=current.rgb || (changedMode&&rgb!=neutral) || (reset&&base.gamma)) {
            if(!before.gamma||!base.gamma||rgb[0]<70||rgb[0]>150) return "gamma";
            for(int i=1;i<=3;i++) if(rgb[i]<65||rgb[i]>100) return "gamma";
            auto target=adjusted(base.lut,rgb);
            Ramp actual{};
            changedRamp=true;
            if(!ramp(screen.d,target,true)||!ramp(screen.d,actual)) return "gamma";
            for(int c=0;c<3;c++) for(int i=0;i<256;i++)
                if(abs(int(actual[c][i])-target[c][i])>512) return "gamma";
            current.rgb=rgb;
        }
        deadline=GetTickCount64()+15000;
        return "";
    }
};
#include <memory>
struct Session {
    Driver driver;
    unique_ptr<Trial> trial;
    map<unsigned,State> original;
    map<unsigned,Adjust> confirmed;
    void reply(string error="") {
        cout<<"{\"error\":\""<<error<<"\",\"active\":"<<(trial?"true":"false")<<"}"<<endl;
    }
    void cancel(string error="",bool retain=false) {
        if(trial&&!trial->restore(retain)) error="restore";
        trial.reset(); reply(error);
    }
    void list() {
        auto all=devices();
        cout<<"{\"screens\":[";
        bool comma=false;
        for(auto &d:all) {
            Screen screen(driver,d,all.size()==1);
            State s;
            if(!screen.read(s)) continue;
            if(confirmed.count(d.id)) s.rgb=confirmed[d.id];
            if(comma) cout<<",";
            comma=true;
            cout<<"{\"id\":"<<d.id<<",\"name\":"<<quote(d.label)<<",\"primary\":"<<d.primary
                <<",\"mode\":"<<show(triple(s.mode))<<",\"custom\":"<<screen.canCreate
                <<",\"scale\":"<<s.scale<<",\"gamma\":"<<s.gamma<<",\"rgb\":["
                <<s.rgb[0]<<","<<s.rgb[1]<<","<<s.rgb[2]<<","<<s.rgb[3]<<"],\"colors\":[";
            for(int i=0;i<5;++i) {
                auto c=s.colors[i];
                if(i) cout<<",";
                cout<<"["<<c.value<<","<<c.lo<<","<<c.hi<<","<<c.step<<"]";
            }
            cout<<"],\"modes\":[";
            bool sep=false;
            for(auto &pair:screen.modes()) {if(sep) cout<<","; cout<<show(pair.first);sep=true;}
            cout<<"]}";
        }
        cout<<"]}"<<endl;
    }
    void command(string line) {
        istringstream in(line);
        string op; in>>op;
        if(op=="list") return list();
        if(op=="undo") return cancel();
        if(op=="keep"||op=="save") {
            if(!trial||trial->held||GetTickCount64()>=trial->deadline) return cancel("expired");
            if(op=="save") return cancel("",true);
            if(!trial->connected()||(trial->changedMode&&!trial->screen.change(trial->current.mode,CDS_UPDATEREGISTRY)))
                return cancel("mode");
            confirmed[trial->screen.d.id]=trial->current.rgb;
            trial->done=true; trial.reset(); return reply();
        }
        unsigned id;
        Mode v{}; int scale,colors[5]; Adjust rgb;
        if(!(in>>id)||(op!="test"&&op!="game"&&op!="reset")) return reply("invalid");
        if(trial&&(trial->held||trial->screen.d.id!=id||op!="test")) return reply("busy");
        if(!trial) {
            auto all=devices();
            for(auto &d:all) if(d.id==id) trial=make_unique<Trial>(driver,d,all.size()==1);
            if(!trial||!trial->screen.read(trial->before)) {trial.reset();return reply("gone");}
            if(confirmed.count(id)) trial->before.rgb=confirmed[id];
            trial->current=trial->before;
            trial->base=original.emplace(id,trial->before).first->second;
        }
        if(op=="reset") {
            auto &s=trial->base;
            v=triple(s.mode); scale=s.scale; rgb=neutral;
            for(int i=0;i<5;i++) colors[i]=s.colors[i].value;
        } else {
            in>>v[0]>>v[1]>>v[2]>>scale;
            for(auto &c:colors) in>>c;
            for(auto &c:rgb) in>>c;
            if(!in||v[0]<320||v[1]<200||v[0]>16384||v[1]>16384||v[2]<1||v[2]>1000) return cancel("invalid");
        }
        if(!trial->connected()) return cancel("gone");
        auto err=trial->apply(v,scale,colors,rgb,op=="test",op=="reset");
        if(!err.empty()) return cancel(err);
        trial->held=op=="game";
        reply();
    }
};
int main(int argc,char **argv) {
    if(argc==2&&string(argv[1])=="--test") {
        Ramp r{}; r[0][255]=65535;
        return adjusted(r,neutral)==r&&adjusted(r,{100,80,100,100})[0][255]==52428?0:1;
    }
    Session session;
    HANDLE input=GetStdHandle(STD_INPUT_HANDLE);
    string pending;
    // The timer and pipe lifetime are independent of Electron and its renderer.
    for(;;) {
        auto &p=session.trial;
        if(p&&!p->held&&GetTickCount64()>=p->deadline) {p->restore();p.reset();}
        DWORD size=0;
        if(!PeekNamedPipe(input,nullptr,0,nullptr,&size,nullptr)) break;
        if(!size) {Sleep(p?30:100);continue;}
        char buf[512]; DWORD n=0;
        if(!ReadFile(input,buf,min(size,DWORD(sizeof(buf))),&n,nullptr)||!n) break;
        pending.append(buf,n);
        size_t end;
        while((end=pending.find('\n'))!=string::npos) {
            session.command(pending.substr(0,end));
            pending.erase(0,end+1);
        }
        if(pending.size()>512) break;
    }
    return 0;
}
