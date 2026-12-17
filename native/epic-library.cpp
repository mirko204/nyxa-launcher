// Read a single Epic Games Launcher window. Never copy the desktop, send
// pixels over the network, or persist an image. The process exits after one read.
#define NOMINMAX
#include <windows.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Storage.Streams.h>
#include <winrt/Windows.Graphics.Imaging.h>
#include <winrt/Windows.Globalization.h>
#include <winrt/Windows.Media.Ocr.h>
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <string>
using namespace winrt;
using namespace Windows::Graphics::Imaging;
using namespace Windows::Media::Ocr;
using namespace Windows::Storage::Streams;

static bool launcher(HWND window) {
    if(!window || !IsWindowVisible(window) || IsIconic(window))return false;
    DWORD pid=0;
    GetWindowThreadProcessId(window,&pid);
    HANDLE process=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,FALSE,pid);
    if(!process)return false;
    wchar_t file[32768]={};
    DWORD len=32768;
    bool ok=QueryFullProcessImageNameW(process,0,file,&len)!=0;
    CloseHandle(process);
    auto name=wcsrchr(file,L'\\');
    return ok && name && !_wcsicmp(name+1,L"EpicGamesLauncher.exe");
}
static BOOL CALLBACK findWindow(HWND w,LPARAM p){
    RECT r{};
    if(launcher(w)&&GetClientRect(w,&r)&&r.right>=600&&r.bottom>=300){
        *reinterpret_cast<HWND*>(p)=w;
        return FALSE;
    }
    return TRUE;
}
static SoftwareBitmap readWindow(HWND window,bool test){
    RECT rect{};
    if(test)rect={0,0,1000,320};
    else if(!GetClientRect(window,&rect))return nullptr;
    int w=rect.right,h=rect.bottom;
    if(w<600||h<300||w>8192||h>8192||w*h>20000000)return nullptr;
    BITMAPINFO info{};
    auto& header=info.bmiHeader;
    header.biSize=sizeof(header);header.biWidth=w;header.biHeight=-h;
    header.biPlanes=1;header.biBitCount=32;header.biCompression=BI_RGB;
    HDC dc=CreateCompatibleDC(nullptr);
    if(!dc)return nullptr;
    void* bits=nullptr;
    auto image=CreateDIBSection(dc,&info,DIB_RGB_COLORS,&bits,nullptr,0);
    if(!image){DeleteDC(dc);return nullptr;}
    auto old=SelectObject(dc,image);
    bool ok=test;
    if(test){
        PatBlt(dc,0,0,w,h,WHITENESS);
        auto font=CreateFontW(-28,0,0,0,FW_NORMAL,FALSE,FALSE,FALSE,DEFAULT_CHARSET,OUT_DEFAULT_PRECIS,
            CLIP_DEFAULT_PRECIS,ANTIALIASED_QUALITY,DEFAULT_PITCH,L"Arial");
        auto previous=SelectObject(dc,font);
        TextOutW(dc,600,40,L"Playtime",8);
        TextOutW(dc,60,120,L"Rocket League",13);
        TextOutW(dc,600,120,L"32 h 17 min",11);
        SelectObject(dc,previous);
        DeleteObject(font);
    }else ok=launcher(window)&&PrintWindow(window,dc,PW_CLIENTONLY|2);
    GdiFlush();
    SelectObject(dc,old);
    DeleteDC(dc);
    if(!ok){DeleteObject(image);return nullptr;}
    DataWriter writer;
    const auto start=static_cast<uint8_t*>(bits);
    writer.WriteBytes(array_view<const uint8_t>(start,start+w*h*4));
    DeleteObject(image);
    SoftwareBitmap bitmap(BitmapPixelFormat::Bgra8,w,h,BitmapAlphaMode::Ignore);
    bitmap.CopyFromBuffer(writer.DetachBuffer());
    return bitmap;
}
int main(int argc,char** argv){
    try{
        if(argc!=2)return 1;
        SetProcessDPIAware();
        HWND w=nullptr;
        bool test=!strcmp(argv[1],"--test");
        if(test)w=nullptr;
        else if(!strcmp(argv[1],"--active"))w=GetForegroundWindow();
        else if(!strcmp(argv[1],"--read"))EnumWindows(findWindow,reinterpret_cast<LPARAM>(&w));
        else return 1;
        if(!test&&!launcher(w)){puts("closed");return 0;}
        init_apartment(apartment_type::multi_threaded);
        auto engine=OcrEngine::TryCreateFromUserProfileLanguages();
        if(!engine){puts("language");return 0;}
        auto bitmap=readWindow(w,test);
        if(!bitmap){puts("empty");return 0;}
        auto result=engine.RecognizeAsync(bitmap).get();
        for(auto const& line:result.Lines()){
            for(auto const& word:line.Words()){
                auto r=word.BoundingRect();
                auto s=to_string(word.Text());
                if(s.find_first_of("\t\r\n")==std::string::npos)
                    printf("%d\t%d\t%d\t%d\t%s\n",int(r.X),int(r.Y),int(r.Width),int(r.Height),s.c_str());
            }
        }
        return 0;
    } catch(...){puts("unavailable");return 0;}
}
