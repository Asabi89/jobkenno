import pytest
from django.http import HttpResponse

from kenno.web.errors import ERRORS, browser_errors


@pytest.mark.parametrize('status', ERRORS)
def test_html_error_keeps_http_status_and_uses_matching_illustration(rf, status):
    original = HttpResponse('Private diagnostic', status=status, headers={'Retry-After': '60', 'Vary': 'Cookie'})
    request = rf.get('/page/', HTTP_ACCEPT='text/html')
    response = browser_errors(lambda _: original)(request)
    assert response.status_code == status
    assert f'web/errors/{status}.webp'.encode() in response.content
    assert b'Private diagnostic' not in response.content
    assert response['Cache-Control'] == 'no-store'
    assert response['X-Robots-Tag'] == 'noindex'
    assert response['Retry-After'] == '60'
    assert set(response['Vary'].split(', ')) == {'Accept', 'Cookie'}


def test_api_responses_keep_their_body_and_content_type(rf):
    request = rf.get('/api/v1/example/', HTTP_ACCEPT='text/html')
    original = HttpResponse('{"code":"not_found"}', status=404, content_type='application/json')
    assert browser_errors(lambda _: original)(request) is original
    assert original.content == b'{"code":"not_found"}'


@pytest.mark.parametrize(('path', 'status', 'art'), [
    ('/maintenance/', 503, 'maintenance'),
    ('/session-expiree/', 200, 'session'),
    ('/assistance/', 200, 'support'),
])
def test_special_pages(client, path, status, art):
    response = client.get(path, HTTP_ACCEPT='text/html')
    assert response.status_code == status
    assert f'web/errors/{art}.webp'.encode() in response.content
    assert response['X-Robots-Tag'] == 'noindex'


def test_unknown_browser_url_uses_custom_404(client):
    response = client.get('/does-not-exist/', HTTP_ACCEPT='text/html')
    assert response.status_code == 404
    assert b'web/errors/404.webp' in response.content
