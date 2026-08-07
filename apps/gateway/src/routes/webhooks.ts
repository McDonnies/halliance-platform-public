import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

type AppKey =
  | 'halliance-hs-integrations'
  | 'cin7-hubspot'
  | 'sales-helper'
  | 'aircall-call-routing'
  | 'sku-generator'
  | 'zoho-salesiq';

type GatewayConfig = Record<AppKey, string | undefined>;

export function buildTargetUrl(target: string | undefined) {
  if (!target) {
    return null;
  }

  const normalizedTarget = target
    .trim()
    .replace(/^['"]+|['",\s]+$/g, '')
    .replace(/\/+$/, '');

  return normalizedTarget || null;
}

export function buildForwardHeaders(request: FastifyRequest) {
  const headers = new Headers();

  for (const [key, value] of Object.entries(request.headers)) {
    if (value == null) {
      continue;
    }

    const normalizedKey = key.toLowerCase();
    if (normalizedKey === 'host' || normalizedKey === 'content-length') {
      continue;
    }

    headers.set(key, Array.isArray(value) ? value.join(', ') : String(value));
  }

  return headers;
}

export function buildForwardPath(request: FastifyRequest, kind: 'api' | 'webhook' | 'site') {
  const params = request.params as { '*': string; app: AppKey } | undefined;
  const rawUrl = request.raw.url ?? '';
  const queryIndex = rawUrl.indexOf('?');
  const query = queryIndex >= 0 ? rawUrl.slice(queryIndex) : '';
  const tail = params?.['*'] ? `/${params['*']}` : '';

  if (kind === 'site') {
    if (params?.app === 'sku-generator') {
      return `/${params.app}${tail}${query}`;
    }

    return `${tail || '/'}${query}`;
  }

  return `/${kind}${tail}${query}`;
}

async function proxyRequest(request: FastifyRequest, target: string, forwardedPath: string) {
  const headers = buildForwardHeaders(request);
  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'manual',
  };

  if (request.method !== 'GET' && request.method !== 'HEAD' && request.body !== undefined) {
    if (typeof request.body === 'string') {
      headers.set('x-halliance-raw-body-base64', Buffer.from(request.body, 'utf8').toString('base64'));
      init.body = request.body;
    } else if (Buffer.isBuffer(request.body) || request.body instanceof Uint8Array) {
      headers.set('x-halliance-raw-body-base64', Buffer.from(request.body).toString('base64'));
      init.body = request.body as BodyInit;
    } else {
      if (!headers.has('content-type')) {
        headers.set('content-type', 'application/json');
      }

      init.body = JSON.stringify(request.body);
    }
  }

  return {
    response: await fetch(`${target}${forwardedPath}`, init),
  };
}

export async function registerWebhookRoutes(fastify: FastifyInstance, config: GatewayConfig) {
  fastify.get('/sku-generator', async (_request, reply) => {
    return reply.redirect('/sku-generator/', 302);
  });

  const proxyHandler =
    (kind: 'api' | 'webhook' | 'site') => async (request: FastifyRequest, reply: FastifyReply) => {
      const params = request.params as { app: AppKey; '*': string } | undefined;
      const app = params?.app;

      if (!app || !(app in config)) {
        return reply.code(404).send({ error: 'Unknown app' });
      }

      const target = buildTargetUrl(config[app]);
      if (!target) {
        return reply.code(503).send({ error: `${app} target is not configured` });
      }

      const forwardedPath = buildForwardPath(request, kind);
      const { response } = await proxyRequest(request, target, forwardedPath);
      const body = Buffer.from(await response.arrayBuffer());
      reply.hijack();
      reply.raw.statusCode = response.status;

      for (const [key, value] of response.headers.entries()) {
        if (key.toLowerCase() === 'transfer-encoding') {
          continue;
        }

        reply.raw.setHeader(key, value);
      }

      reply.raw.end(body);
      return reply;
    };

  fastify.all('/:app/webhook/*', proxyHandler('webhook'));
  fastify.all('/:app/api/*', proxyHandler('api'));
  fastify.all('/:app/*', proxyHandler('site'));

  fastify.all('/:app/webhook', proxyHandler('webhook'));
  fastify.all('/:app/api', proxyHandler('api'));
  fastify.all('/:app', proxyHandler('site'));
}
