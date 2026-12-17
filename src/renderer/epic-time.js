async function epicDialog() {
  showLayer(`<div class="overlay" data-close><div class="pop dialog" id="epic-dialog">
   <h3>Epic Games</h3><div id="epic-body" aria-live="polite">…</div>
   <div class="actions"><button class="btn btn-glass btn-sm" data-close>Fermer</button>
   <button class="btn btn-primary btn-sm" id="epic-confirm" disabled>Continuer</button></div>
 </div></div>`);
  const root = $('#epic-dialog'),
    body = $('#epic-body'),
    button = $('#epic-confirm');
  const errors = {
    auth: 'Code ou session expiré. Reconnecte-toi.',
    denied: 'Epic a refusé la lecture des heures.',
    offline: 'Epic indisponible. Tes heures sont conservées.',
    storage: 'Chiffrement Windows indisponible.',
    format: 'Réponse Epic non reconnue.',
    busy: 'Synchronisation déjà en cours.',
  };
  let action = 'login';
  async function perform(task) {
    button.disabled = true;
    const field = root.querySelector('input');
    const value = field?.value;
    body.textContent = 'Chargement…';
    let state;
    try {
      state = await api['epic:time'](task, task === 'code' ? value : undefined);
    } catch {
      state = { error: 'offline' };
    }
    if (!root.isConnected) return;
    button.disabled = false;
    const message = errors[state.error];
    if (task === 'login' && !message) {
      body.innerHTML = `<p>Connecte-toi sur epicgames.com. Copie la valeur <b>authorizationCode</b> dans ce champ uniquement.</p>
       <input class="text-input" type="password" maxlength="512" placeholder="Code temporaire Epic" aria-label="Code temporaire Epic" autocomplete="off" spellcheck="false">`;
      const input = body.querySelector('input');
      input.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          button.click();
        }
      };
      input.focus();
      action = 'code';
      button.textContent = 'Synchroniser';
      return;
    }
    if (state.connected) {
      const label = state.last
        ? state.count + ' jeu(x) · ' + new Date(state.last).toLocaleString('fr-BE')
        : 'Aucun import';
      const manual = S.games.some((g) => g.platform === 'epic' && g.manualTime);
      body.innerHTML = `<p>${esc(message || label)}</p><p>${manual ? 'Les corrections manuelles restent prioritaires. ' : ''}Mise à jour au démarrage et après chaque partie.</p><button class="link-btn" id="epic-forget">Déconnecter sur ce PC</button>`;
      body.querySelector('#epic-forget').onclick = () => perform('unlink');
      action = state.error === 'auth' ? 'login' : 'sync';
      button.textContent = action === 'login' ? 'Reconnecter' : 'Actualiser';
    } else {
      body.textContent =
        message ||
        'Connecte-toi une fois dans ton navigateur pour récupérer tes heures de jeu automatiquement via Legendary.';
      action = 'login';
      button.textContent = 'Ouvrir Epic';
    }
  }
  button.onclick = () => perform(action);
  await perform('info');
}
