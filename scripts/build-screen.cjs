const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
module.exports = function buildScreen(batch) {
  const ref = '58f816d5e2d362cdd8ab6962bda0d16d0705d79f';
  const base = '.pad-build/ADLX-' + ref;
  const archive = '.pad-build/adlx.zip';
  fs.mkdirSync('.pad-build', { recursive: true });
  if (!fs.existsSync(base + '/SDK/Include/ADLX.h')) {
    execFileSync('curl.exe', [
      '-fsSL',
      '--retry',
      '3',
      '-o',
      archive,
      'https://codeload.github.com/GPUOpen-LibrariesAndSDKs/ADLX/zip/' + ref,
    ]);
    execFileSync('tar.exe', ['-xf', archive, '-C', '.pad-build', 'ADLX-' + ref + '/SDK/Include']);
  }
  const command =
    'call "' +
    batch +
    '" && cl /nologo /std:c++17 /utf-8 /EHsc /O2 /MT /I"' +
    base +
    '/SDK/Include" /Fo.pad-build\\display.obj /Fenative\\display.exe native\\display.cpp user32.lib gdi32.lib && native\\display.exe --test';
  execFileSync(process.env.ComSpec, ['/d', '/s', '/c', '"' + command + '"'], {
    windowsVerbatimArguments: true,
    stdio: 'inherit',
  });
};
