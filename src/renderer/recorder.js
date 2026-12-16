let starting = false;
async function toggleRecording(replay = false) {
  if (starting) return;
  if (S.rec) {
    if (S.rec.recorder.state === 'recording') S.rec.recorder.stop();
    return;
  }
  starting = true;
  const s = S.settings,
    inputs = [];
  let ctx,
    begun = false;
  const cleanup = () => {
    inputs.forEach((stream) => stream.getTracks().forEach((t) => t.stop()));
    ctx?.close();
  };
  try {
    await api['video:source'](S.sourceId || '');
    const display = await navigator.mediaDevices.getDisplayMedia({
      video: { height: { max: s.quality }, frameRate: { max: s.fps } },
      audio: S.platform === 'win32' && s.recordSystem,
    });
    inputs.push(display);
    const output = new MediaStream(display.getVideoTracks());
    if (s.recordMic) {
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: { noiseSuppression: s.recordFilter, echoCancellation: true },
      });
      inputs.push(mic);
      ctx = new AudioContext();
      await ctx.resume();
      const mixed = ctx.createMediaStreamDestination();
      for (const stream of inputs)
        if (stream.getAudioTracks().length) ctx.createMediaStreamSource(stream).connect(mixed);
      output.addTrack(mixed.stream.getAudioTracks()[0]);
    } else display.getAudioTracks().forEach((t) => output.addTrack(t));
    const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((x) =>
      MediaRecorder.isTypeSupported(x),
    );
    const r = new MediaRecorder(output, {
      mimeType,
      videoBitsPerSecond: s.bitrate * 1e6,
      videoKeyFrameIntervalDuration: 2000,
    });
    const seconds = gameById(S.running[0])?.pc?.duration || s.replayDuration;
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
        api['captures:recordState'](false);
        if (s.captureSound) beep(440);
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
    S.rec = { recorder: r, replay, timer: setInterval(tick, 500) };
    tick();
    $('#rec-chip').classList.add('on');
    api['captures:recordState'](true);
    if (s.captureSound) beep(880);
    refreshCaptureViews();
  } catch (e) {
    cleanup();
    if (begun) await api['video:end']().catch(() => {});
    toast(t('cap.recError'), errMsg(e));
  } finally {
    starting = false;
  }
}
