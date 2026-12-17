let starting = false,
  captureBus = null;
function micOptions(s) {
  return { noiseSuppression: !!s.recordFilter, echoCancellation: !!s.recordFilter, autoGainControl: false };
}
function updateCaptureGain(k, value) {
  const node = captureBus?.gains[k];
  if (node)
    node.gain.setTargetAtTime(Math.max(0, Math.min(100, value)) / 100, node.context.currentTime, 0.015);
}
function makeCaptureBus(ctx, s, mixed) {
  const gains = {},
    next = {};
  function gain(k) {
    if (gains[k]) return gains[k];
    const n = ctx.createGain();
    n.gain.value = Math.max(0, Math.min(100, s[k] ?? 100)) / 100;
    n.connect(mixed);
    gains[k] = n;
    return n;
  }
  function pcm({ key, bytes }) {
    if (!['recordSystemGain', 'recordChatGain'].includes(key) || ctx.state !== 'running') return;
    const samples = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
    const b = ctx.createBuffer(2, samples.length / 2, 48000);
    for (let ch = 0; ch < 2; ch++) {
      const channel = b.getChannelData(ch);
      for (let i = 0; i < channel.length; i++) channel[i] = samples[2 * i + ch] / 32768;
    }
    const now = ctx.currentTime;
    const start = next[key] >= now && next[key] < now + 0.18 ? next[key] : now + 0.035;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(gain(key));
    src.start(start);
    next[key] = start + b.duration;
  }
  return { gain, gains, pcm };
}
let pausedReplay = false,
  retryReplay,
  lastReplayError = '';
function syncReplay() {
  clearTimeout(retryReplay);
  const action = controls.decision({
    running: !!S.running.length,
    autoReplay: S.settings.autoReplay,
    paused: pausedReplay,
    automatic: S.rec?.automatic,
    manual: S.rec && !S.rec.automatic,
  });
  if (starting) return;
  if (action === 'stop' && S.rec.recorder.state === 'recording') S.rec.recorder.stop();
  if (action === 'start') toggleRecording(true, true);
}
function gameChanged() {
  if (!S.running.length) {
    pausedReplay = false;
    lastReplayError = '';
  }
  syncReplay();
}
function resetAuto() {
  pausedReplay = false;
  lastReplayError = '';
  if (S.rec?.automatic) {
    if (S.rec.recorder.state === 'recording') S.rec.recorder.stop();
  } else syncReplay();
}
async function clipKey() {
  if (S.rec?.replay) return saveReplay();
  if (S.rec) return flash('Enregistrement manuel en cours.');
  if (!S.running.length) return flash('En attente d’un jeu détecté.');
  if (!S.settings.autoReplay) return flash('Clips automatiques désactivés dans la barre latérale › Clips.');
  pausedReplay = false;
  syncReplay();
  flash(lastReplayError || 'Mémoire tampon en préparation. Réessaie dans quelques secondes.');
}

async function toggleRecording(replay = false, automatic = false) {
  if (starting) return;
  if (S.rec) {
    if (S.rec.recorder.state === 'recording') {
      if (S.rec.automatic) pausedReplay = true;
      S.rec.recorder.stop();
    }
    return;
  }
  starting = true;
  const s = S.settings,
    inputs = [];
  const isolated = !!(s.recordSystem && s.recordApp);
  let ctx,
    begun = false;
  const cleanup = () => {
    inputs.forEach((stream) => stream.getTracks().forEach((t) => t.stop()));
    captureBus = null;
    if (isolated) api['pc:run']('audioStop').catch(() => {});
    ctx?.close();
  };
  try {
    await api['video:source'](S.sourceId || '');
    const display = await navigator.mediaDevices.getDisplayMedia({
      video: { height: { max: s.quality }, frameRate: { max: s.fps } },
      audio: S.platform === 'win32' && s.recordSystem && !isolated,
    });
    inputs.push(display);
    const output = new MediaStream(display.getVideoTracks());
    if (s.recordMic || isolated || display.getAudioTracks().length) {
      ctx = new AudioContext({ sampleRate: 48000 });
      await ctx.resume();
      const mixed = ctx.createMediaStreamDestination();
      captureBus = makeCaptureBus(ctx, s, mixed);
      if (display.getAudioTracks().length)
        ctx.createMediaStreamSource(display).connect(captureBus.gain('recordSystemGain'));
      if (s.recordMic) {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: micOptions(s) });
        inputs.push(mic);
        const src = ctx.createMediaStreamSource(mic);
        if (s.recordFilter) {
          const filter = ctx.createBiquadFilter();
          filter.type = 'highpass';
          filter.frequency.value = 80;
          src.connect(filter).connect(captureBus.gain('recordMicGain'));
        } else src.connect(captureBus.gain('recordMicGain'));
      }
      if (isolated) await api['pc:run']('audioStart');
      output.addTrack(mixed.stream.getAudioTracks()[0]);
    }
    const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((x) =>
      MediaRecorder.isTypeSupported(x),
    );
    const r = new MediaRecorder(output, {
      mimeType,
      videoBitsPerSecond: s.bitrate * 1e6,
      videoKeyFrameIntervalDuration: replay ? 1000 : 2000,
    });
    const seconds = gameById(S.running[0])?.pc?.duration || s.replayDuration;
    if (automatic && (!S.running.length || !S.settings.autoReplay)) {
      cleanup();
      return;
    }
    await api['video:begin'](!!replay, seconds);
    begun = true;
    let pending = Promise.resolve(),
      queue = 0;
    const stop = () => {
      if (r.state === 'recording') r.stop();
    };
    display.getVideoTracks()[0].onended = stop;
    r.ondataavailable = ({ data }) => {
      if (!data.size) return;
      queue++;
      pending = pending
        .then(async () => api['video:write'](await data.arrayBuffer()))
        .catch((e) => {
          stop();
          flash(errMsg(e));
        })
        .finally(() => queue--);
      if (queue > 10) {
        stop();
        flash('Disque trop lent. Capture interrompue.');
      }
    };
    r.onerror = stop;
    r.onstop = async () => {
      clearInterval(S.rec?.timer);
      cleanup();
      try {
        await pending;
        await api['video:end']();
      } catch (e) {
        flash(errMsg(e));
      } finally {
        S.rec = null;
        $('#rec-chip').classList.remove('on');
        api['captures:recordState'](false, replay);
        retryReplay = setTimeout(syncReplay, 900);
        if (!automatic && s.captureSound) beep(440);
        refreshCaptureViews();
      }
    };
    r.start(500);
    const start = Date.now();
    const tick = () => {
      const n = Math.floor((Date.now() - start) / 1000);
      $('#rec-time').textContent =
        (replay ? 'REPLAY ' : '') +
        String(Math.floor(n / 60)).padStart(2, '0') +
        ':' +
        String(n % 60).padStart(2, '0');
    };
    lastReplayError = '';
    S.rec = { recorder: r, replay, automatic, timer: setInterval(tick, 500) };
    tick();
    $('#rec-chip').classList.add('on');
    api['captures:recordState'](true, replay);
    if (!automatic && s.captureSound) beep(880);
    refreshCaptureViews();
  } catch (e) {
    cleanup();
    if (begun) await api['video:end']().catch(() => {});
    api['pc:run']('captureError', { message: errMsg(e) }).catch(() => {});
    if (!automatic || lastReplayError !== errMsg(e)) toast(t('cap.recError'), errMsg(e));
    if (automatic) {
      lastReplayError = errMsg(e);
      retryReplay = setTimeout(syncReplay, 15000);
    }
  } finally {
    starting = false;
    if (automatic && S.rec) syncReplay();
  }
}
