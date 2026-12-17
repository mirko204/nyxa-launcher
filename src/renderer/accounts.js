function accountsHtml() {
  return '<div id="account-list" aria-live="polite">Chargement…</div>';
}
async function mountAccounts() {
  const root = $('#account-list');
  if (!root) return;
  const en = S.settings.language === 'en';
  const tr = (fr, english) => (en ? english : fr);
  const controls = (key, label, id = '') =>
    `<button class="btn btn-glass btn-sm" data-account="${key}" data-account-game="${esc(id)}">${esc(label)}</button>`;
  const errors = {
    closed: tr(
      'Ouvre la bibliothèque Epic en vue liste et laisse sa fenêtre ouverte, sans la réduire.',
      'Open the Epic library in list view and leave it unminimized.',
    ),
    language: tr(
      'La reconnaissance de texte Windows est indisponible pour cette langue.',
      'Windows text recognition is unavailable for this language.',
    ),
    busy: tr('Réessaie après la partie ou la lecture en cours.', 'Try again after the game or current scan.'),
    expired: tr(
      'Relance la lecture pour confirmer ce total.',
      'Read the library again to confirm this total.',
    ),
    unavailable: tr(
      'Lecture indisponible. Tu peux toujours corriger le total dans le profil du jeu.',
      'Reading unavailable. You can still edit the total in the game profile.',
    ),
    empty: tr(
      'Aucune durée reconnue. Affiche le titre du jeu et la colonne Temps de jeu dans Epic.',
      'Show the game title and Play Time column in Epic.',
    ),
  };
  const spotify = await sp('info').catch(() => null);
  const source = (platform) => S.games.filter((g) => g.platform === platform);
  const games = (list) =>
    list
      .map((g) =>
        settingRow(
          esc(g.name),
          esc(g.timeSource || 'Myrix'),
          `<button class="link-btn boxed" data-account="profile" data-account-game="${esc(g.id)}">${fmtDur(g.playMs)} ›</button>`,
        ),
      )
      .join('');
  const group = (title) => `<div class="group-title">${esc(title)}</div>`;
  function draw(info) {
    if (!root.isConnected) return;
    const steam = source('steam'),
      riot = source('riot'),
      epic = source('epic');
    const sync = info.synced || [];
    const status = info.error
      ? errors[info.error]
      : sync.length
        ? tr('Dernière lecture importée', 'Last import') +
          ' · ' +
          new Date(Math.max(...sync.map((r) => r.date))).toLocaleString(S.settings.language)
        : '';
    const details = tr(
      'Dans Epic, affiche la bibliothèque en liste. Myrix lit uniquement la fenêtre Epic sur ce PC. Aucune image enregistrée ni envoyée.',
      'Show the Epic library in list view. Myrix reads only the Epic window locally. No image is saved or sent.',
    );
    root.innerHTML =
      group(tr('Services', 'Services')) +
      settingRow(
        'Steam',
        esc(steam[0]?.steamProfile || tr('Compte local', 'Local account')) +
          ' · ' +
          steam.length +
          tr(' jeux détectés', ' games detected'),
        controls('steam', tr('Actualiser', 'Refresh')),
      ) +
      settingRow(
        'Spotify',
        spotify?.connected ? tr('Connecté', 'Connected') : tr('Non connecté', 'Not connected'),
        `<button class="btn btn-glass btn-sm" data-hub="spotify">${spotify?.connected ? tr('Gérer', 'Manage') : tr('Connecter', 'Connect')}</button>`,
      ) +
      group('Epic Games') +
      settingRow(
        tr('Importer les heures visibles', 'Import visible hours'),
        details,
        controls('read', tr('Lire Epic', 'Read Epic')),
      ) +
      (status ? `<p class="account-note">${esc(status)}</p>` : '') +
      (info.preview || [])
        .map((r) =>
          settingRow(
            esc(r.name),
            tr(
              'Vérifie ce total avant de remplacer le temps actuel.',
              'Check this total before replacing your time.',
            ),
            controls('apply', tr('Importer ', 'Import ') + fmtDur(r.minutes * 60000), r.id),
          ),
        )
        .join('') +
      settingRow(
        tr('Lecture automatique', 'Automatic reading'),
        tr(
          'Une fois par minute si Epic est au premier plan. Seuls les jeux déjà validés sont actualisés.',
          'Once per minute when Epic is in front. Updates only confirmed games.',
        ),
        `<button role="switch" aria-label="Epic" aria-checked="${!!info.auto}" class="toggle ${info.auto ? 'on' : ''}" data-account="toggle"></button>`,
      ) +
      games(epic) +
      group('Riot Games') +
      `<p class="account-note">${tr('Myrix suit les sessions sur ce PC. Pour reprendre tes heures antérieures, clique sur la durée du jeu puis sur Corriger.', 'Myrix tracks sessions on this PC. Select the duration to set a previous total.')}</p>` +
      games(riot);
  }
  let pending = false;
  async function action(key, id) {
    if (pending) return;
    pending = true;
    try {
      if (key === 'profile') return openHub('profile', gameById(id));
      if (key === 'steam') {
        await setGames(await api['games:scan']());
        return;
      }
      if (key === 'read')
        root.querySelector('[data-account="read"]').textContent = tr('Lecture…', 'Reading…');
      draw(await api['accounts:epic'](key, id));
    } catch {
      draw({ error: 'unavailable' });
    } finally {
      pending = false;
    }
  }
  root.onclick = (e) => {
    const button = e.target.closest('[data-account]');
    if (button) action(button.dataset.account, button.dataset.accountGame);
  };
  await action('info');
}
