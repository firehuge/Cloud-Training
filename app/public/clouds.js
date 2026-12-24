import { layout } from './canvas.js';
import { AZURE_KINDS, AZURE_PRESETS, azureDetails, azureDrop, azureForms, azureIcon, azureNote, layoutAzure } from './azure.js';
import { OCI_KINDS, OCI_PRESETS, ociDetails, ociDrop, ociForms, ociIcon, ociNote, layoutOci } from './oci.js';
import { GCP_KINDS, GCP_PRESETS, gcpDetails, gcpDrop, gcpForms, gcpIcon, gcpNote, layoutGcp } from './gcp.js';
import { awsReserved, azureReserved, gcpReserved, ociReserved } from './cidr.js';

/**
 * Everything on the page that differs between the clouds. The AWS palette and inspector are in app.js. The other
 * clouds bring theirs in own.
 */
export const CLOUDS = {
  aws: {
    name: 'AWS', account: 'account', yours: 'AWS account', prefix: '', cli: 'AWS CLI', help: 'help', tryCmd: 'aws ec2 describe-vpcs', tryUrl: 'http://www.shop.example/ or an IP address', short: (a) => a,
    engine: 'Two free AWS simulators. Each has its own separate account.', first: 'VPC', drop: 'a VPC or subnet', layout, tops: (t) => t.vpcs, servers: (t) => t.instances,
    nets: (t) => t.vpcs.filter((v) => !v.isDefault).map((v) => [v.cidr, v.name || v.id]), net: 'VPC', join: 'A transit gateway or peering', reserved: awsReserved, keeps: 'five', small: 28, large: 16, sizes: 'AWS VPCs and subnets go from /16 to /28.',
  },
  azure: {
    name: 'Azure', account: 'subscription', yours: 'Azure subscription', prefix: 'azure-', cli: 'Azure CLI', help: '--help', tryCmd: 'az group list -o table', tryUrl: 'http://20.0.0.4/ or an IP address', short: (a) => a.slice(0, 8),
    engine: 'A free Azure simulator. Your sandbox has its own subscription in it.', first: 'resource group', drop: 'a resource group or virtual network', layout: layoutAzure, tops: (t) => t.groups, servers: (t) => t.vms,
    nets: (t) => t.vnets.flatMap((v) => v.cidrs.map((r) => [r, v.name])), net: 'virtual network', join: 'Peering', reserved: azureReserved, keeps: 'five', small: 29, large: 2, sizes: 'Azure virtual networks and subnets go from /2 to /29.', exams: 'AZ-900 and AZ-104',
    own: { kinds: AZURE_KINDS, presets: AZURE_PRESETS, details: azureDetails, forms: azureForms, icon: azureIcon, note: azureNote, drop: azureDrop, api: 'Azure', warn: { group: 'Everything in this resource group is deleted with it.' }, internet: 'Everyone outside your subscription. Traffic from here needs a public IP address, and a network security group that allows it.', around: (t, ids) => t.groups.filter((g) => ids.some((i) => i?.startsWith(g.id + '/'))).map((g) => g.id) },
  },
  gcp: {
    name: 'Google Cloud', button: 'GCP', account: 'project', yours: 'Google Cloud project', prefix: 'gcp-', cli: 'gcloud CLI', help: '--help', tryCmd: 'gcloud compute networks list', tryUrl: 'http://203.0.113.1/ or an IP address', short: (a) => a,
    engine: 'A free Google Cloud simulator. Your sandbox has its own project in it.', first: 'VPC network', drop: 'a VPC or subnet', layout: layoutGcp, tops: (t) => t.vpcs, servers: (t) => t.vms,
    nets: (t) => t.subnets.map((s) => [s.cidr, `${t.vpcs.find((v) => v.id === s.vpc)?.name || 'VPC'}, ${s.name}`]), net: 'subnet', join: 'VPC Network Peering', reserved: gcpReserved, keeps: 'four', small: 29, large: 8, sizes: 'Google Cloud subnets go from /8 to /29. A VPC has no range of its own.', exams: 'Associate Cloud Engineer and Professional Cloud Architect',
    own: { kinds: GCP_KINDS, presets: GCP_PRESETS, details: gcpDetails, forms: gcpForms, icon: gcpIcon, note: gcpNote, drop: gcpDrop, api: 'Google Cloud', warn: { vpc: 'Its subnets and firewall rules are deleted with it.', bucket: 'All files in it are deleted too.', lb: 'Its address, servers and health check stay.' }, internet: 'Everyone outside your project. Traffic from here needs an external IP address, and a VPC firewall rule that allows it.', around: (t, ids) => t.vpcs.filter((v) => ids.includes(v.id) || [...t.subnets, ...t.vms, ...t.firewalls].some((x) => x.vpc === v.id && ids.includes(x.id))).map((v) => v.id) },
  },
  oci: {
    name: 'Oracle Cloud', button: 'OCI', account: 'tenancy', yours: 'Oracle Cloud tenancy', prefix: 'oci-', cli: 'OCI CLI', help: '--help', tryCmd: 'oci network vcn list --compartment-id {{account}}', tryUrl: 'http://203.0.113.20/ or an IP address', short: (a) => a.replace('ocid1.tenancy.oc1..', ''),
    engine: 'A free Oracle Cloud simulator. Your sandbox has its own tenancy in it.', first: 'VCN', drop: 'a VCN or subnet', layout: layoutOci, tops: (t) => t.vcns, servers: (t) => t.instances,
    nets: (t) => t.subnets.map((s) => [s.cidr, `${t.vcns.find((v) => v.id === s.vcn)?.name || 'VCN'}, ${s.name}`]), net: 'subnet', join: 'Local peering gateway', reserved: ociReserved, keeps: 'three', small: 30, large: 16, sizes: 'Oracle Cloud VCNs go from /16 to /30, and subnets from /16 to /30.', exams: 'OCI Foundations and OCI Architect Associate',
    own: { kinds: OCI_KINDS, presets: OCI_PRESETS, details: ociDetails, forms: ociForms, icon: ociIcon, note: ociNote, drop: ociDrop, api: 'Oracle Cloud', warn: { vcn: 'Its subnets, gateways and security lists are deleted with it.', bucket: 'All files in it are deleted too.', compartment: 'Everything in this compartment must be gone first.' }, internet: 'Everyone outside your tenancy. Traffic from here needs a public IP address, a route to an internet gateway, and a security list or network security group that allows it.', around: (t, ids) => t.vcns.filter((v) => ids.includes(v.id) || [...t.subnets, ...t.instances, ...t.securityLists, ...t.nsgs, ...t.gateways].some((x) => x.vcn === v.id && ids.includes(x.id))).map((v) => v.id) },
  },
};
export const cloudOf = (project) => Object.keys(CLOUDS).find((c) => CLOUDS[c].prefix && project.startsWith(CLOUDS[c].prefix)) || 'aws';
/** lab3 is "Lab 3", azure-lab3 is "Azure Lab 3". */
export const labName = (id) => { const c = CLOUDS[cloudOf(id)]; return `${c.prefix ? (c.button || c.name) + ' ' : ''}${id.slice(c.prefix.length).replace(/^lab/, 'Lab ')}`; };
