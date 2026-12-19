# SPDX-License-Identifier: GPL-3.0-or-later
"""Independent Legendary adapter. JSON over anonymous pipes only."""
import json
import logging
import re
import sys

from legendary.api.egs import EPCAPI
from legendary.models.exceptions import InvalidCredentialsError

logging.disable(logging.CRITICAL)


def sync(api, request):
    if request.get('action') == 'login':
        return {'url': api.get_auth_url()}
    if request.get('action') in ('code', 'rocket-link'):
        user = api.start_session(authorization_code=request['value'])
    elif request.get('action') in ('refresh', 'rocket-launch'):
        user = api.start_session(refresh_token=request['value'])
    else:
        return {'error': 'invalid'}
    account = user['account_id']
    if not re.fullmatch('[a-fA-F0-9]{32}', account):
        return {'error': 'invalid'}
    out = {'account': account, 'refresh': user['refresh_token']}
    if request['action'].startswith('rocket-'):
        out['name'] = user.get('displayName') or account[-6:]
        if request['action'] == 'rocket-launch':
            if account != request.get('account'):
                return {'error': 'auth'}
            try:
                out['ticket'] = api.get_game_token()['code']
            except Exception:
                out['error'] = 'offline'
        return out
    try:
        # Same account library and artifact IDs as the Playnite Epic extension.
        response = api.session.get(
            'https://library-service.live.use1a.on.epicgames.com/library/api/public/playtime/account/'
            + account + '/all', timeout=15, allow_redirects=False)
        if response.status_code in (401, 403):
            return dict(out, error='denied')
        response.raise_for_status()
        rows = response.json()
        if not isinstance(rows, list):
            return dict(out, error='format')
        out['rows'] = [[r['artifactId'], r['totalTime']] for r in rows
                       if isinstance(r, dict) and isinstance(r.get('artifactId'), str)
                       and type(r.get('totalTime')) is int and r['totalTime'] >= 0]
    except Exception:
        out['error'] = 'offline'
    return out


if __name__ == '__main__':
    try:
        answer = sync(EPCAPI(timeout=12), json.load(sys.stdin))
    except InvalidCredentialsError:
        answer = {'error': 'auth'}
    except Exception:
        answer = {'error': 'offline'}
    print(json.dumps(answer, ensure_ascii=True))
