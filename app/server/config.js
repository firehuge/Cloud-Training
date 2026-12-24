import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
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
