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
/** Password for the admin dashboard. When empty, APP_PASSWORD is used instead. */
export const ADMIN_PASSWORD = env.ADMIN_PASSWORD || '';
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
export const CLOUDS = ['aws', 'azure', 'gcp', 'oci'];
/** ENABLED_CLOUDS is a list. GCP_ENABLED=1 and OCI_ENABLED=1 add Google Cloud and Oracle Cloud to it, so the Compose files of two clouds do not have to agree on one list. */
const asked = ['aws', ...(env.ENABLED_CLOUDS || '').split(',').map((s) => s.trim().toLowerCase()), ...(env.GCP_ENABLED === '1' ? ['gcp'] : []), ...(env.OCI_ENABLED === '1' ? ['oci'] : [])];
export const ENABLED_CLOUDS = CLOUDS.filter((c) => asked.includes(c));
export const CLOUD_NAMES = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', oci: 'Oracle Cloud' };
/** What to do when somebody asks for a cloud that this server does not have. */
export const howToEnable = (cloud) => `${CLOUD_NAMES[cloud]} is not turned on in this installation. Turn it on in the Updates window, or run this on the server: ./install.sh --clouds ${CLOUDS.filter((c) => c === cloud || ENABLED_CLOUDS.includes(c)).join(',')}`;
export const AZURE_ENABLED = ENABLED_CLOUDS.includes('azure');
export const GCP_ENABLED = ENABLED_CLOUDS.includes('gcp');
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

/**
 * Google Cloud is optional too: --clouds aws,gcp. The token is a made-up value. The simulator does not check it,
 * but Terraform and gcloud want to send one.
 */
export const GCLOUD_BIN = env.GCLOUD_BIN || 'gcloud';
export const GCP = {
  label: 'floci-gcp',
  url: (env.GCP_ENDPOINT || 'http://floci-gcp:4588').replace(/\/+$/, ''),
  healthPath: '/health',
  region: 'us-central1',
  zone: 'us-central1-a',
  user: 'trainee@cloud-simulator.example',
  token: 'cloud-simulator-training-token',
};

/**
 * Oracle Cloud is optional too: --clouds aws,oci. The key is a made-up one. The simulator reads the tenancy from
 * the signature but does not check the signature itself, so any key works, and only on the simulator.
 */
export const OCI_ENABLED = ENABLED_CLOUDS.includes('oci');
export const OCI_BIN = env.OCI_BIN || 'oci';
export const OCI = {
  label: 'floci-oci',
  url: (env.OCI_ENDPOINT || 'http://floci-oci:4599').replace(/\/+$/, ''),
  healthPath: '/health',
  region: 'us-ashburn-1',
  user: 'ocid1.user.oc1..cloudsimulator',
  fingerprint: 'aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99',
};
