const fs = require('node:fs');
const path = require('node:path');
const isRocket = g => g?.platform === 'epic' && (/^epic:sugar$/i.test(g.id) || /^rocket\s*league\b/i.test(g.name));

// Check the local publisher before requesting a one-use Epic launch ticket.
function verifyLauncher(exe) {
  if (process.platform !== 'win32' || !/^[a-z]:\\/i.test(exe)) return Promise.resolve(false);
  const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = [
    '$s = Get-AuthenticodeSignature -LiteralPath $env:MYRIX_RL_EXE',
    'if ($s.Status -ne "Valid") {exit 1}',
    '$publisher = $s.SignerCertificate.GetNameInfo("SimpleName",$false)',
    'if ($publisher -notin @("Psyonix, LLC","Psyonix LLC","EasyAntiCheat Oy")) {exit 1}',
    'exit 0'
  ].join('; ');
  return new Promise(resolve => {
    require('node:child_process').execFile(powershell, ['-NoProfile','-NonInteractive','-Command',script],
      {env:{...process.env, PSModulePath:path.join(path.dirname(powershell), "Modules"), MYRIX_RL_EXE:exe},windowsHide:true,timeout:15000}, err=>resolve(!err));
  });
}

function create({file, verify = verifyLauncher, safeStorage, run, shell, start, running, exists = fs.existsSync}) {
  let pending;
  let profile, busy = false, error = '', lastStart = 0;
  if (fs.existsSync(file)) {
    try {
      profile = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
      if (!profile?.refresh || !profile.account) throw Error();
    } catch { profile = null; error = 'auth'; }
  }
  const enabled = () => !!pending || !!profile || fs.existsSync(file);
  const info = () => ({pending:pending?.name || '', enabled:enabled(), name:profile?.name || '', busy, error});
  function persist(next) {
    try {
      fs.writeFileSync(file+'.tmp',safeStorage.encryptString(JSON.stringify(next)),{mode:0o600});
      fs.renameSync(file+'.tmp',file);
      profile = next;
    } catch { throw Error('storage'); }
  }
  async function manage(action, value) {
    if (action === 'info') return info();
    if (busy) return {...info(), error:'busy'};
    busy = true;
    try {
      if (action === 'cancel') { pending = undefined; error = ''; return {...info(),busy:false}; }
      if (action === 'unlink') {
        pending = undefined;
        fs.rmSync(file+'.tmp',{force:true});
        fs.rmSync(file,{force:true});
        profile = null;
        error = '';
        return {...info(),busy:false};
      }
      if (!safeStorage.isEncryptionAvailable()) throw Error('storage');
      if (action === 'confirm') {
        if (!pending || !pending.name || pending.name !== value) throw Error('auth');
        persist(pending);
        pending = undefined;
        error = '';
      } else if (action === 'login') {
        const url = new URL((await run({action:'login'})).url);
        if (url.origin !== 'https://www.epicgames.com' || url.pathname !== '/id/login') throw Error('offline');
        await shell.openExternal(url.href);
        error = '';
      } else if (action === 'code' || action === 'launch') {
        let request, exe, namespace;
        if (action === 'code') {
          let code = String(value || '').trim();
          if (code.startsWith('{')) { try {code = JSON.parse(code).authorizationCode;} catch {code = '';} }
          if (typeof code !== 'string') throw Error('auth');
          if (!/^[\w.-]{16,512}$/.test(code)) throw Error('auth');
          request = {action:'rocket-link',value:code};
        } else {
          if (pending) throw Error('pending');
          if (!profile) throw Error('auth');
          if (running() || Date.now()-lastStart < 15000) throw Error('running');
          const g = value;
          namespace = g?.rocket?.ns;
          if (!isRocket(g) || !/^epic:sugar$/i.test(g.id) || !g.installDir ||
              !/^[a-f0-9]{32}$/i.test(namespace || '') ||
              !/^Binaries[\\/]Win64[\\/](?:Launcher|RocketLeague_EAC)\.exe$/i.test(g.rocket.exe)) throw Error('install');
          exe = path.join(g.installDir, g.rocket.exe);
          if (!exists(exe) || !(await verify(exe))) throw Error('install');
          request = {action:'rocket-launch',account:profile.account,value:profile.refresh};
        }
        const result = await run(request);
        if (!result.refresh || !/^[a-f0-9]{32}$/i.test(result.account || '') || (request.account && result.account !== request.account))
          throw Error(result.error === 'auth' || request.account && result.account ? 'auth' : 'offline');
        const next = {account:result.account, refresh:result.refresh, name:result.name || result.account.slice(-6)};
        if (action === 'code') pending = next;
        else persist(next);
        if (action === 'launch') {
          if (!/^[\w.-]{16,512}$/.test(result.ticket || '')) throw Error('offline');
          if (running()) throw Error('running');
          await start(exe, ['-AUTH_LOGIN=unused','-AUTH_PASSWORD='+result.ticket,'-AUTH_TYPE=exchangecode',
            '-epicapp=Sugar','-epicenv=Prod','-EpicPortal','-epicusername='+next.name,
            '-epicuserid='+next.account,'-epiclocale=fr','-epicsandboxid='+namespace]);
          lastStart = Date.now();
        }
        error = '';
      } else throw Error('invalid');
    } catch (e) {
      error = ['auth','pending','storage','running','install','invalid'].includes(e.message) ? e.message : 'offline';
    } finally { busy = false; }
    return info();
  }
  return {enabled, manage:(action,v)=>['info','code','login','unlink','confirm','cancel'].includes(action) ? manage(action,v) : {error:'invalid'},
    launch:g=>manage('launch',g)};
}
module.exports = {create, isRocket, verifyLauncher};
