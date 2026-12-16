using System;
using System.Runtime.InteropServices;
namespace Myrix {
  [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")]
  internal class PolicyClient {}
  [ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  internal interface IPolicy {
    void GetMixFormat(); void GetDeviceFormat(); void ResetDeviceFormat();
    void SetDeviceFormat(); void GetProcessingPeriod(); void SetProcessingPeriod();
    void GetShareMode(); void SetShareMode(); void GetPropertyValue(); void SetPropertyValue();
    [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
  }
  public static class Endpoint {
    public static void Set(string id) {
      var client=(IPolicy)new PolicyClient();
      try {
        Marshal.ThrowExceptionForHR(client.SetDefaultEndpoint(id,0));
        Marshal.ThrowExceptionForHR(client.SetDefaultEndpoint(id,1));
      } finally { Marshal.ReleaseComObject(client); }
    }
  }
}
