// Isolate one process tree with the Windows audio engine. No game hooks.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <mmreg.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audioclientactivationparams.h>
#include <wrl.h>
#include <vector>
#include <cstdlib>

using namespace Microsoft::WRL;

class Activation : public RuntimeClass<RuntimeClassFlags<ClassicCom>,
    IActivateAudioInterfaceCompletionHandler, FtmBase> {
public:
    HANDLE ready = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    ComPtr<IAudioClient> client;
    ~Activation() { if (ready) CloseHandle(ready); }

    STDMETHODIMP ActivateCompleted(IActivateAudioInterfaceAsyncOperation* operation) override {
        HRESULT hr = E_FAIL;
        ComPtr<IUnknown> result;
        if (SUCCEEDED(operation->GetActivateResult(&hr, &result)) && SUCCEEDED(hr) && result)
            result.As(&client);
        SetEvent(ready);
        return S_OK;
    }
};

static int capture(DWORD pid) {
    auto callback = Make<Activation>();
    if (!callback || !callback->ready) return 2;
    AUDIOCLIENT_ACTIVATION_PARAMS settings{};
    settings.ActivationType = AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
    settings.ProcessLoopbackParams.TargetProcessId = pid;
    settings.ProcessLoopbackParams.ProcessLoopbackMode = PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE;
    PROPVARIANT params{};
    params.vt = VT_BLOB;
    params.blob = {sizeof(settings), reinterpret_cast<BYTE*>(&settings)};
    ComPtr<IActivateAudioInterfaceAsyncOperation> activation;
    if (FAILED(ActivateAudioInterfaceAsync(VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
            __uuidof(IAudioClient), &params, callback.Get(), &activation))) return 3;
    if (WaitForSingleObject(callback->ready, 6000) != WAIT_OBJECT_0 || !callback->client) return 4;
    auto client = callback->client;
    WAVEFORMATEX format{WAVE_FORMAT_PCM,2,48000,192000,4,16,0};
    const DWORD flags = AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK |
        AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
    if (FAILED(client->Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 200000, 0, &format, nullptr))) return 5;
    HANDLE tick = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    ComPtr<IAudioCaptureClient> stream;
    if (!tick || FAILED(client->SetEventHandle(tick)) ||
        FAILED(client->GetService(IID_PPV_ARGS(&stream))) || FAILED(client->Start())) return 6;
    DWORD written = 0;
    WriteFile(GetStdHandle(STD_ERROR_HANDLE), "READY\n",6,&written,nullptr);
    auto output = GetStdHandle(STD_OUTPUT_HANDLE);
    std::vector<BYTE> silence;
    while (WaitForSingleObject(tick, 2000) == WAIT_OBJECT_0) {
        UINT32 frames = 0;
        for (;;) {
            if (FAILED(stream->GetNextPacketSize(&frames))) return 7;
            if (!frames) break;
            BYTE* audio = nullptr;
            DWORD state = 0;
            if (FAILED(stream->GetBuffer(&audio,&frames,&state,nullptr,nullptr))) return 8;
            DWORD bytes = frames * format.nBlockAlign;
            if (state & AUDCLNT_BUFFERFLAGS_SILENT) {
                silence.resize(bytes);
                audio = silence.data();
            }
            BOOL ok = WriteFile(output, audio, bytes, &written, nullptr);
            stream->ReleaseBuffer(frames);
            if (!ok || written != bytes) return 9;
        }
    }
    return 10;
}
int main(int argc,char** argv) {
    if (argc != 2 || FAILED(CoInitializeEx(nullptr,COINIT_MULTITHREADED))) return 1;
    DWORD pid = strtoul(argv[1],nullptr,10);
    int status = pid ? capture(pid) : 1;
    CoUninitialize();
    return status;
}
