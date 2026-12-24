"""Non-destructive staging gates. No environment files, mail sends or scheduler calls."""
import argparse
import base64
import os
import re
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

if not __debug__:
    raise RuntimeError('Run with assertions enabled.')


def approved_origin(origin):
    url = urlsplit(origin)
    if (url.scheme != 'https' or not url.hostname or origin != 'https://' + url.hostname
            or not re.fullmatch(r'idea-committer-[a-z0-9-]+\.vercel\.app', url.hostname)):
        raise ValueError('Expected the approved Idea Committer Preview HTTPS origin')
    return origin


def verify_entry(browser, origin, key, *, local=False):
    if local:
        assert re.fullmatch(r'https://127\.0\.0\.1:\d+', origin)
    else:
        approved_origin(origin)
    assert re.fullmatch(r'[a-zA-Z0-9_-]{32,128}', key), 'Missing or invalid staging access key'
    ctx = browser.new_context(ignore_https_errors=local)
    try:
        def get(path, status, headers=None):
            response = ctx.request.get(origin + path, headers=headers or {}, max_redirects=0, timeout=30000)
            assert response.status == status, (path, response.status, status)
            assert 'noindex' in response.headers.get('x-robots-tag',''), path
            assert 'no-store' in response.headers.get('cache-control',''), path
            return response

        # Confirm the expected app challenge before sending any secret.
        landing = get('/', 401)
        assert landing.headers.get('www-authenticate') == 'Basic realm="Private staging"'
        for path in ['/ideas','/robots.txt','/api/ideas','/api/account/export']:
            get(path, 401)
        token = base64.b64encode(('tester:' + key).encode()).decode()
        auth = {'Authorization':'Basic ' + token}
        document = get('/', 200, auth).text()
        assert 'Private staging' in document
        asset = re.search(r'src="(/_next/static/[^"?]+\.js)(?:\?[^"]*)?"', document)
        assert asset, 'No compiled application script found'
        get(asset[1], 401)
        assert 'Disallow: /' in get('/robots.txt', 200, auth).text()
        get('/api/account/export', 401, auth)
        get('/api/admin/users', 404, auth)
        result = get('/api/ideas?limit=1', 200, auth).json()
        assert result['total'] >= 1 and len(result['ideas']) == 1, 'Staging idea library is empty'
        print('PASS private challenge, member boundary, static files, no indexing and seeded database')
    finally:
        ctx.close()

    ui = browser.new_context(ignore_https_errors=local, service_workers='block',
        viewport={'width':320,'height':800},
        http_credentials={'username':'tester','password':key,'origin':origin})
    try:
        ui.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/')
                 and r.request.method == 'GET' else r.abort())
        page = ui.new_page()
        page.set_default_timeout(20000)
        for path in ['/','/ideas','/account','/privacy']:
            assert page.goto(origin + path).status == 200
            page.get_by_role('complementary',name='Environment').wait_for()
            page.get_by_role('button',name='Switch to dark theme').wait_for()
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        print('PASS browser authentication and private mobile pages')
    finally:
        ui.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--origin', required=True)
    options = parser.parse_args()
    if os.environ.get('IDEA_STAGE') != 'private' or options.origin != os.environ.get('APP_URL'):
        raise SystemExit('Expected IDEA_STAGE=private and an exact match with the injected APP_URL')
    approved_origin(options.origin)
    try:
        with sync_playwright() as driver:
            browser = driver.chromium.launch()
            try:
                verify_entry(browser, options.origin, os.environ.get('STAGING_ACCESS_KEY',''))
            finally:
                browser.close()
    except AssertionError as failure:
        raise SystemExit('Private verification failed. '+str(failure)) from None
    except Exception as failure:
        raise SystemExit('Private verification failed. '+type(failure).__name__) from None
