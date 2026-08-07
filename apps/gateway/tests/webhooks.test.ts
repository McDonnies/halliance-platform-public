import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FastifyRequest } from 'fastify';

import {
  buildForwardHeaders,
  buildForwardPath,
  buildTargetUrl,
} from '../src/routes/webhooks.js';

function fakeRequest(overrides: Partial<FastifyRequest>) {
  return {
    headers: {},
    params: {},
    raw: { url: '/' },
    ...overrides,
  } as unknown as FastifyRequest;
}

describe('buildTargetUrl', () => {
  it('returns null when the target is unset or blank', () => {
    assert.equal(buildTargetUrl(undefined), null);
    assert.equal(buildTargetUrl(''), null);
    assert.equal(buildTargetUrl('   '), null);
  });

  it('strips quotes, trailing commas and trailing slashes left by .env parsing', () => {
    assert.equal(buildTargetUrl('"http://sales-helper:3000/",'), 'http://sales-helper:3000');
    assert.equal(buildTargetUrl("  'http://cin7:8080'  "), 'http://cin7:8080');
    assert.equal(buildTargetUrl('http://aircall:3000///'), 'http://aircall:3000');
  });
});

describe('buildForwardHeaders', () => {
  it('preserves signature headers so upstream HMAC verification still passes', () => {
    const headers = buildForwardHeaders(
      fakeRequest({
        headers: {
          'x-hub-signature-256': 'sha256=abc123',
          'x-hubspot-signature-v3': 'deadbeef',
          authorization: 'Bearer token',
        },
      }),
    );

    assert.equal(headers.get('x-hub-signature-256'), 'sha256=abc123');
    assert.equal(headers.get('x-hubspot-signature-v3'), 'deadbeef');
    assert.equal(headers.get('authorization'), 'Bearer token');
  });

  it('drops host and content-length, which belong to the gateway hop', () => {
    const headers = buildForwardHeaders(
      fakeRequest({
        headers: {
          Host: 'gateway.example.com',
          'Content-Length': '42',
          'content-type': 'application/json',
        },
      }),
    );

    assert.equal(headers.has('host'), false);
    assert.equal(headers.has('content-length'), false);
    assert.equal(headers.get('content-type'), 'application/json');
  });

  it('joins repeated headers instead of dropping all but one', () => {
    const headers = buildForwardHeaders(
      fakeRequest({ headers: { 'x-forwarded-for': ['10.0.0.1', '10.0.0.2'] } }),
    );

    assert.equal(headers.get('x-forwarded-for'), '10.0.0.1, 10.0.0.2');
  });
});

describe('buildForwardPath', () => {
  it('rebuilds the webhook path and carries the query string over', () => {
    const request = fakeRequest({
      params: { '*': 'meta/instagram', app: 'halliance-hs-integrations' },
      raw: { url: '/halliance-hs-integrations/webhook/meta/instagram?hub.mode=subscribe' },
    } as Partial<FastifyRequest>);

    assert.equal(
      buildForwardPath(request, 'webhook'),
      '/webhook/meta/instagram?hub.mode=subscribe',
    );
  });

  it('falls back to the bare prefix when there is no tail', () => {
    const request = fakeRequest({
      params: { '*': '', app: 'cin7-hubspot' },
      raw: { url: '/cin7-hubspot/api' },
    } as Partial<FastifyRequest>);

    assert.equal(buildForwardPath(request, 'api'), '/api');
  });

  it('keeps the app prefix for sku-generator site requests and strips it for the others', () => {
    const sku = fakeRequest({
      params: { '*': 'assets/app.js', app: 'sku-generator' },
      raw: { url: '/sku-generator/assets/app.js' },
    } as Partial<FastifyRequest>);

    const other = fakeRequest({
      params: { '*': 'assets/app.js', app: 'sales-helper' },
      raw: { url: '/sales-helper/assets/app.js' },
    } as Partial<FastifyRequest>);

    assert.equal(buildForwardPath(sku, 'site'), '/sku-generator/assets/app.js');
    assert.equal(buildForwardPath(other, 'site'), '/assets/app.js');
  });
});
