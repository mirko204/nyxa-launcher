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
async function rocketDialog() {
  showLayer(`<div class="overlay" data-close><div class="pop dialog" id="rocket-profile">
    <h3>Comptes Epic</h3><div class="rl-version">Myrix 0.9.2 · Connexion facultative</div>
    <p><b>Fortnite</b> · Compte du lanceur Epic Games</p>
    <p>Garde ton compte Fortnite connecté dans Epic Games.</p>
    <hr><p><b>Rocket League</b></p>
    <div id="rl-status" aria-live="polite">Chargement…</div>
    <div class="actions"><button class="btn btn-glass btn-sm" data-close>Fermer</button>
    <button class="btn btn-primary btn-sm" id="rl-connect" disabled>Connecter</button></div>
    <button class="link-btn" id="rl-time">Synchroniser les heures Epic</button>
  </div></div>`);
  const root = $('#rocket-profile'), body = $('#rl-status'), button = $('#rl-connect');
  $('#rl-time').onclick = () => epicDialog();
  const errors = {
    auth:'Code ou session expiré. Reconnecte ton compte.',
    offline:'Epic indisponible. Réessaie dans un instant.',
    storage:'Chiffrement Windows indisponible.',
    busy:'Opération en cours. Réessaie dans un instant.',
    install:'Vérifie les fichiers dans Epic puis relance la détection.',
    running:'Ferme Rocket League avant de le relancer.'
  };
  async function perform(task, selection) {
    button.disabled = true;
    const value = selection ?? body.querySelector('input')?.value;
    body.textContent = 'Chargement…';
    const state = await api['epic:rocket'](task, value).catch(() => ({error:'offline'}));
    if (!root.isConnected) return;
    button.disabled = false;
    if (state.pending) {
      body.textContent = 'Compte trouvé · ' + state.pending;
      const note = document.createElement('p');
      note.textContent = errors[state.error] || 'C’est bien ton ancien pseudo Rocket League ? Si tu vois ton pseudo Fortnite, annule et change de compte sur le site Epic dans ton navigateur.';
      const cancel = document.createElement('button');
      cancel.className = 'link-btn';
      cancel.textContent = 'Annuler';
      cancel.onclick = () => perform('cancel');
      body.append(note, cancel);
      button.textContent = 'Utiliser pour Rocket League';
      button.onclick = () => perform('confirm', state.pending);
      return;
    }
    if (task === 'login' && !state.error) {
      body.innerHTML = `<p>Sur epicgames.com, connecte ton ancien compte Rocket League. Colle uniquement la valeur de <b>authorizationCode</b> ici. Ne la partage jamais.</p>
        <input class="text-input" type="password" maxlength="512" placeholder="Code temporaire Epic" aria-label="Code temporaire Epic" autocomplete="off">`;
      const field = body.querySelector('input');
      field.focus();
      field.onkeydown = e => { if(e.key === 'Enter') {e.preventDefault();button.click();} };
      button.textContent = 'Vérifier le pseudo';
      button.onclick = () => perform('code');
      return;
    }
    body.textContent = state.enabled ? 'Compte dédié · ' + (state.name || 'À reconnecter') : 'Compte du lanceur Epic Games';
    const note = document.createElement('p');
    note.textContent = errors[state.error] || (state.enabled ? 'Lance Rocket League depuis Myrix pour utiliser ce compte. Fortnite reste sur le compte du lanceur Epic.' : 'Connecte ton ancien compte ici pour le réserver à Rocket League dans Myrix.');
    body.append(note);
    if (state.enabled) {
      const forget = document.createElement('button');
      forget.className = 'link-btn';
      forget.textContent = 'Revenir au compte du lanceur Epic';
      forget.onclick = () => perform('unlink');
      body.append(forget);
    }
    button.textContent = state.enabled ? 'Changer de compte' : 'Connecter un autre compte';
    button.onclick = () => perform('login');
  }
  await perform('info');
}
