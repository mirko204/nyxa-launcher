const compactMix = (() => {
  function group(list) {
    const grouped = new Map();
    for (const row of list) {
      if (row.kind !== 'App') continue;
      const key = row.name.toLowerCase(),
        prev = grouped.get(key);
      if (!prev) grouped.set(key, { ...row, app: row.name, pids: [row.pid] });
      else {
        prev.pids.push(row.pid);
        prev.mute = prev.mute && row.mute;
        prev.volume = Math.max(prev.volume, row.volume);
        prev.icon ||= row.icon;
      }
    }
    return [...grouped.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  function mount(el, { call, error, quick = false, loaded, alive = () => el.isConnected }) {
    const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
    let rows = [],
      tail = Promise.resolve(),
      pending = 0,
      key = '',
      disposed = false;
    const live = () => !disposed && el.isConnected && alive();
    const idle = () =>
      !el.querySelector('input:active,select:focus') && !el.closest('[hidden]') && !document.hidden;
    function render(list) {
      rows = [...list.filter((d) => d.main), ...(quick ? [] : group(list))];
      const open = el.querySelector('details')?.open;
      const line = (d, i) => {
        const device = d.kind !== 'App',
          name = esc(d.name),
          verb = d.mute ? 'Réactiver' : 'Couper';
        const art = d.icon
          ? `<img src="${esc(d.icon)}" alt="">`
          : device
            ? icon(d.kind === 'Capture' ? 'mic' : 'volume', 16)
            : `<b>${esc(d.name[0])}</b>`;
        const label = device
          ? `<select data-device aria-label="${d.kind === 'Render' ? 'Sortie' : 'Micro'}" title="${name}">${list
              .filter((o) => o.kind === d.kind)
              .map((o) => `<option value="${esc(o.id)}" ${o.main ? 'selected' : ''}>${esc(o.name)}</option>`)
              .join('')}</select>`
          : `<span title="${name}">${name}</span>`;
        return `<div class="mxRow"><div class="mxArt">${art}</div>${label}<div class="mxTrack"><input type="range" min="0" max="100" data-vol="${i}" value="${d.volume}" aria-label="Volume · ${name}"><i></i></div><output>${d.volume}%</output><button type="button" class="${d.mute ? 'silent' : ''}" data-silent="${i}" title="${verb} · ${name}" aria-label="${verb} · ${name}">${icon(d.mute ? 'off' : d.kind === 'Capture' ? 'mic' : 'volume', 16)}</button></div>`;
      };
      const stereo = rows.find((d) => d.kind === 'Render' && d.stereo);
      const advanced =
        stereo && !quick
          ? `<details ${open ? 'open' : ''}><summary>${icon('settings', 15)} Balance</summary><label>G<input type="range" data-bal="${rows.indexOf(stereo)}" min="-100" max="100" value="${stereo.balance || 0}" aria-label="Balance"><output>${stereo.balance || 0}</output>D</label></details>`
          : '';
      const at = rows.findIndex((d) => d.kind === 'App');
      el.innerHTML = rows.length
        ? rows.map((d, i) => (i === at ? '<hr>' : '') + line(d, i)).join('') + advanced
        : 'Aucun périphérique';
      loaded?.(list);
    }
    function refresh(patch) {
      if (!live() || (!patch && (pending || !idle()))) return;
      pending++;
      tail = tail
        .then(() => call('mixer', patch || {}))
        .then((list) => {
          if (!live() || pending !== 1 || (!patch && !idle())) return;
          const next = JSON.stringify(list);
          if (key !== next || patch?.choose) {
            const focused = el.querySelector('input[data-vol]:focus')?.dataset.vol;
            key = next;
            render(list);
            if (focused != null)
              el.querySelector('[data-vol="' + focused + '"]')?.focus({ preventScroll: true });
          }
        })
        .catch((e) => {
          key = '';
          if (!rows.length) el.textContent = 'Audio indisponible';
          if (patch) error(e);
        })
        .finally(() => pending--);
      return tail;
    }
    const patch = (d, values) => refresh({ id: d.id, app: d.app, ...values });
    el.classList.add('mx');
    el.oninput = (e) => {
      const t = e.target;
      if (t.type === 'range') {
        const vol = t.dataset.vol != null;
        (vol ? t.parentElement : t).nextElementSibling.textContent = t.value + (vol ? '%' : '');
      }
    };
    el.onchange = (e) => {
      const t = e.target,
        attr = t.dataset;
      if (attr.device != null) {
        t.blur();
        refresh({ id: t.value, choose: true });
      } else if (attr.vol != null) patch(rows[attr.vol], { volume: +t.value });
      else if (attr.bal != null) patch(rows[attr.bal], { balance: +t.value });
    };
    el.onclick = (e) => {
      const b = e.target.closest('button[data-silent]');
      if (!b) return;
      const d = rows[b.dataset.silent];
      b.disabled = true;
      patch(d, { mute: !d.mute })?.finally(() => (b.disabled = false));
    };
    refresh();
    const poll = setInterval(() => refresh(), 5500);
    let busy = false;
    const meters = setInterval(async () => {
      if (busy || !live() || document.hidden || el.closest('[hidden]') || !rows.length) return;
      busy = true;
      try {
        const peaks = await call('peaks');
        if (live())
          el.querySelectorAll('.mxTrack i').forEach((bar, i) => {
            const d = rows[i],
              level = d.mute ? 0 : Math.max(0, ...(d.pids || [d.kind]).map((k) => peaks[k] || 0));
            bar.style.width = Math.min(100, level) + '%';
          });
      } catch {
      } finally {
        busy = false;
      }
    }, 160);
    return {
      refresh,
      dispose() {
        disposed = true;
        clearInterval(poll);
        clearInterval(meters);
      },
    };
  }
  return { group, mount };
})();
if (typeof module !== 'undefined') module.exports = compactMix;
