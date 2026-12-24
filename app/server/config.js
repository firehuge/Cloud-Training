import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
/** The same number as the VERSION file at the top of the repository, which is not part of the container image. */
export const APP_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
export const PORT = Number(env.PORT || 8088);
export const HOST = env.HOST || '0.0.0.0';
export const DATA_DIR = path.resolve(env.DATA_DIR || path.join(ROOT, '.data'));
export const AWS_BIN = env.AWS_BIN || 'aws';
export const TF_BIN = env.TF_BIN || 'terraform';
export const TF_CLI_CONFIG = env.TF_CLI_CONFIG_FILE || '';
export const APP_PASSWORD = env.APP_PASSWORD || '';
export const REGION = 'us-east-1';
export const TF_CONCURRENCY = Number(env.TF_CONCURRENCY || 2);

/** Each engine is a separate simulated AWS cloud. Neither needs an account or a licence. */
export const ENGINES = {
  localstack: {
    label: 'LocalStack',
    url: env.LOCALSTACK_URL || 'http://localstack:4566',
    healthPath: '/_localstack/health',
    alb: false, rds: false, waf: false, lambdaRuns: true,
    rootAccount: '000000000000',
  },
  moto: {
    label: 'Moto (ALB, RDS, WAF)',
    url: env.MOTO_URL || 'http://moto:5000',
    healthPath: '/moto-api/config',
    alb: true, rds: true, waf: true, lambdaRuns: false,
    rootAccount: '123456789012',
  },
};
export const DEFAULT_ENGINE = ENGINES[env.DEFAULT_ENGINE] ? env.DEFAULT_ENGINE : 'localstack';

/**
 * Azure is optional: ./install.sh --clouds aws,azure adds its engine and turns it on here. The tenant and
 * app are the ones floci-az starts with. They are not secrets: they only work on the simulator.
 */
export const CLOUDS = ['aws', 'azure'];
export const ENABLED_CLOUDS = [...new Set(['aws', ...(env.ENABLED_CLOUDS || '').split(',').map((s) => s.trim().toLowerCase())])].filter((c) => CLOUDS.includes(c));
export const AZURE_ENABLED = ENABLED_CLOUDS.includes('azure');
export const AZ_BIN = env.AZ_BIN || 'az';
export const AZURE = {
  label: 'floci-az',
  url: (env.AZURE_ENDPOINT || 'http://floci-az:4577').replace(/\/+$/, ''),
  healthPath: '/health',
  location: 'eastus',
  tenant: '00000000-0000-0000-0000-000000000002',
  client: '11111111-1111-1111-1111-111111111111',
  secret: 'floci-az-dev-secret',
};
