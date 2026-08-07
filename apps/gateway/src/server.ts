import dotenv from 'dotenv';
import Fastify from 'fastify';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerWebhookRoutes } from './routes/webhooks.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
  path: path.resolve(__dirname, '../../../.env'),
});

async function start() {
  const fastify = Fastify({ logger: true });

  fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    done(null, body);
  });

  fastify.addContentTypeParser(/^multipart\/form-data\b/i, { parseAs: 'buffer' }, (_request, body, done) => {
    done(null, body);
  });

  fastify.get('/health', async () => ({
    status: 'ok',
    cin7HubspotTargetConfigured: Boolean(process.env.CIN7_HUBSPOT_TARGET),
    salesHelperTargetConfigured: Boolean(process.env.SALES_HELPER_TARGET),
    hallianceHsIntegrationsTargetConfigured: Boolean(process.env.HALLIANCE_HUBSPOT_TARGET),
    aircallCallRoutingTargetConfigured: Boolean(process.env.AIRCALL_CALL_ROUTING_TARGET),
    skuGeneratorTargetConfigured: Boolean(process.env.SKU_GENERATOR_TARGET),
    zohoSalesIqTargetConfigured: Boolean(process.env.ZOHO_SALESIQ_TARGET),
  }));

  await registerWebhookRoutes(fastify, {
    'halliance-hs-integrations': process.env.HALLIANCE_HUBSPOT_TARGET,
    'cin7-hubspot': process.env.CIN7_HUBSPOT_TARGET,
    'sales-helper': process.env.SALES_HELPER_TARGET,
    'aircall-call-routing': process.env.AIRCALL_CALL_ROUTING_TARGET,
    'sku-generator': process.env.SKU_GENERATOR_TARGET,
    'zoho-salesiq': process.env.ZOHO_SALESIQ_TARGET,
  });

  const port = Number(process.env.PORT || 8080);
  await fastify.listen({ host: '0.0.0.0', port });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
