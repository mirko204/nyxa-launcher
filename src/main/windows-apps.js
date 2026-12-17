const { execFile } = require('node:child_process');
const path = require('node:path');
const { promisify } = require('node:util');
const { createHash } = require('node:crypto');
const run = promisify(execFile);
const system = process.env.SystemRoot || 'C:\\Windows';
// Enumerate the Start menu as the current Windows user. Resolve shell icons
// by PIDL so packaged applications and classic shortcuts use the same path.
const command = String.raw`
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$ErrorActionPreference='Stop'
try {
 Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public static class StartIcon {
 [DllImport("shell32.dll",CharSet=CharSet.Unicode)]
 static extern int SHParseDisplayName(string name,IntPtr ctx,out IntPtr pidl,uint flags,IntPtr attrs);
 [DllImport("shell32.dll",CharSet=CharSet.Unicode)]
 static extern IntPtr SHGetFileInfo(IntPtr pidl,uint attr,IntPtr info,uint size,uint flags);
 [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr handle);
 public static string Load(string id){
  IntPtr pidl=IntPtr.Zero,info=IntPtr.Zero,icon=IntPtr.Zero;
  try {
   if(SHParseDisplayName(@"shell:AppsFolder\"+id,IntPtr.Zero,out pidl,0,IntPtr.Zero)!=0)return "";
   int size=IntPtr.Size+8+680;
   info=Marshal.AllocHGlobal(size);
   if(SHGetFileInfo(pidl,0,info,(uint)size,0x108)==IntPtr.Zero)return "";
   icon=Marshal.ReadIntPtr(info);
   if(icon==IntPtr.Zero)return "";
   using(var bitmap=Icon.FromHandle(icon).ToBitmap())
   using(var stream=new System.IO.MemoryStream()){
    bitmap.Save(stream,System.Drawing.Imaging.ImageFormat.Png);
    return Convert.ToBase64String(stream.ToArray());
   }
  } catch{return "";}
  finally{
   if(icon!=IntPtr.Zero)DestroyIcon(icon);
   Marshal.FreeHGlobal(info);
   Marshal.FreeCoTaskMem(pidl);
  }
 }
}
'@
} catch {}
$rows=@(Get-StartApps | ForEach-Object {
 $png=''
 if('StartIcon' -as [type]){ $png=[StartIcon]::Load($_.AppID) }
 [pscustomobject]@{name=$_.Name;app=$_.AppID;png=$png}
})
ConvertTo-Json -Compress -InputObject $rows
`;
function catalog(rows, games) {
  const skip = new Set(
    games
      .flatMap((g) => [g.name, g.steamAppId ? 'steam.app.' + g.steamAppId : ''])
      .map((s) => String(s).trim().toLowerCase()),
  );
  const result = new Map();
  for (const { app, name, png } of rows) {
    if (
      typeof app !== 'string' ||
      typeof name !== 'string' ||
      !name.trim() ||
      !app ||
      /[\x00-\x1f",]/.test(app)
    )
      continue;
    if (
      skip.has(name.trim().toLowerCase()) ||
      skip.has(app.toLowerCase()) ||
      /^(myrix|uninstall\b|désinstaller\b)/i.test(name)
    )
      continue;
    const id = createHash('sha256').update(app.toLowerCase()).digest('hex');
    result.set(id, {
      id,
      name,
      app,
      icon:
        typeof png === 'string' && /^iVBORw0KGgo[a-zA-Z0-9+/=]+$/.test(png)
          ? 'data:image/png;base64,' + png
          : null,
    });
  }
  return result;
}
function createApps(getGames) {
  let entries, pending;
  return {
    async list(refresh = false) {
      if (!pending && (!entries || refresh)) {
        pending = run(
          path.join(system, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
          ['-NoProfile', '-NonInteractive', '-Command', command],
          { windowsHide: true, timeout: 45000, maxBuffer: 32 * 1024 * 1024 },
        )
          .then(({ stdout }) => {
            entries = catalog(JSON.parse(stdout.trim()), getGames());
          })
          .finally(() => {
            pending = null;
          });
      }
      await pending;
      return [...entries.values()]
        .map(({ id, name, icon }) => ({ id, name, icon }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async open(id) {
      const item = entries?.get(id);
      if (!item) throw Error('Application introuvable');
      // Explorer may hand off the activation to another instance and exit with 1.
      await new Promise((resolve, reject) => {
        const child = require('node:child_process').spawn(
          path.join(system, 'explorer.exe'),
          ['shell:AppsFolder\\' + item.app],
          { stdio: 'ignore', windowsHide: true },
        );
        child.once('error', reject);
        child.once('spawn', () => {
          child.unref();
          resolve();
        });
      });
      return true;
    },
  };
}
module.exports = { catalog, createApps };
