// Build the optional WASAPI helper in the x64 Visual Studio developer environment.
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const where = path.join(
  process.env['ProgramFiles(x86)'],
  'Microsoft Visual Studio',
  'Installer',
  'vswhere.exe',
);
if (!fs.existsSync(where) && !process.env.GITHUB_ACTIONS) {
  console.warn('Sans Visual Studio, la capture isolée par application restera indisponible.');
} else {
  const installation = execFileSync(
    where,
    [
      '-latest',
      '-products',
      '*',
      '-requires',
      'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
      '-property',
      'installationPath',
    ],
    { encoding: 'utf8' },
  ).trim();
  if (!installation) throw Error('Visual Studio C++ x64 requis');
  const batch = path.join(installation, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat');
  const command =
    'call "' +
    batch +
    '" && cl /nologo /std:c++17 /EHsc /O2 /MT /Foprocess-audio.obj /Fenative\\process-audio.exe native\\process-audio.cpp ole32.lib mmdevapi.lib && cl /nologo /std:c++17 /EHsc /O2 /MT /I.pad-build/package/include /Fo.pad-build\\sticks.obj /Fenative\\sticks.exe native\\sticks.cpp .pad-build\\package\\native\\x64\\ViGEmClient.lib xinput.lib winmm.lib && native\\sticks.exe --test' +
    ' && cl /nologo /std:c++17 /EHsc /O2 /MT /Fo.pad-build\\epic-library.obj /Fenative\\epic-library.exe native\\epic-library.cpp windowsapp.lib user32.lib gdi32.lib';
  execFileSync(process.env.ComSpec, ['/d', '/s', '/c', '"' + command + '"'], {
    windowsVerbatimArguments: true,
    cwd: path.join(__dirname, '..'),
    stdio: 'inherit',
  });
  // A separate image path keeps the probe outside the HidHide exception for sticks.exe.
  const probe = path.join(__dirname, '../native/pad-check.exe');
  fs.copyFileSync(path.join(__dirname, '../native/sticks.exe'), probe);
  execFileSync(probe, ['--probe']);
  fs.rmSync(path.join(__dirname, '../process-audio.obj'), { force: true });
}
