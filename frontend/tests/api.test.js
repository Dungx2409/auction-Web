import { describe, it, expect, vi, afterEach } from 'vitest';
import { api, ApiClientError } from '../src/lib/api';

describe('Frontend API client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds query strings cleanly and sends credentials + X-Requested-With header', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ success: true, products: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const data = await api.get('/api/products', {
      q: 'watch',
      page: 2,
      empty: '',
      ignored: null,
      tags: ['gold', 'vintage'],
    });

    expect(data).toEqual({ success: true, products: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/products?q=watch&page=2&tags=gold&tags=vintage');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('include');
    expect(init.headers['X-Requested-With']).toBe('XMLHttpRequest');
    expect(init.headers.Accept).toBe('application/json');
  });

  it('serializes JSON payloads on POST and preserves FormData on upload', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ success: true }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await api.post('/api/products/1/bids', { amount: 1600000 });
    const [, postInit] = fetchMock.mock.calls[0];
    expect(postInit.headers['Content-Type']).toBe('application/json');
    expect(postInit.body).toBe(JSON.stringify({ amount: 1600000 }));

    const form = new FormData();
    form.append('carrier', 'GHN');
    await api.upload('/api/orders/1/payment-confirmation', form);
    const [, uploadInit] = fetchMock.mock.calls[1];
    expect(uploadInit.headers['Content-Type']).toBeUndefined();
    expect(uploadInit.body).toBe(form);
  });

  it('throws structured ApiClientError for API errors and network failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          success: false,
          error: 'Forbidden action',
          code: 'CSRF_ORIGIN_DENIED',
          details: { field: 'origin' },
        }),
      })
    );

    await expect(api.post('/api/test', {})).rejects.toMatchObject({
      name: 'ApiClientError',
      message: 'Forbidden action',
      status: 403,
      code: 'CSRF_ORIGIN_DENIED',
      details: { field: 'origin' },
    });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api.get('/api/health')).rejects.toSatisfy(
      (err) => err instanceof ApiClientError && err.status === 0 && err.code === 'NETWORK_ERROR'
    );
  });
});
