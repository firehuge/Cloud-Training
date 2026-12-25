import { esc } from './canvas.js';
import { cloudOf, labName } from './clouds.js';
import { EXAMS, QUESTIONS } from './questions.js';
import { downloadReport } from './report.js';

// Guided courses: numbered modules that mix reading, hands-on labs and practice checkpoints.
// A reading step counts as done once you have tried a practice question on that exam in the same topic.
// A lab step counts as done when the lab is complete. A checkpoint counts when enough questions of that exam were last answered correctly.
const notes = (exam, topic, title) => ({ kind: 'notes', exam, topic, title });
const lab = (id, title) => ({ kind: 'lab', lab: id, title });
const check = (exam, need, title) => ({ kind: 'exam', exam, need, title });

export const COURSES = [
  { id: 'networking-101', title: 'Cloud Networking 101', level: 'Beginner', minutes: 240, clouds: ['aws', 'azure', 'gcp', 'oci'],
    summary: 'CIDR ranges, private networks, subnets, routes, NAT and firewalls, first on AWS and then on Azure, Google Cloud and Oracle Cloud.',
    modules: [
      { title: 'Addresses, ranges and subnets', steps: [notes('clf', 'network', 'How cloud networks and CIDR ranges fit together'), lab('lab1', 'Build a VPC, a subnet and a security group')] },
      { title: 'Servers, routes and firewalls on AWS', steps: [lab('lab3', 'Launch a web server and control its security group'), lab('lab9', 'Lock down the database tier')] },
      { title: 'The same ideas on Azure', steps: [notes('az900', 'network', 'Virtual networks, subnets and network security groups'), lab('azure-lab1', 'Resource group, virtual network and subnets'), lab('azure-lab3', 'Virtual machine and network security group'), lab('azure-lab7', 'Multi-tier app: chaining network security groups'), lab('azure-lab10', 'Troubleshooting: NSG priority conflict and broken egress')] },
      { title: 'The same ideas on Google Cloud', steps: [notes('ace', 'network', 'Global VPC networks, subnets and firewall rules'), lab('gcp-lab1', 'A global VPC with subnets in two regions'), lab('gcp-lab3', 'A web server behind the VPC firewall'), lab('gcp-lab7', 'Three-tier network tags and firewall chaining'), lab('gcp-lab10', 'Troubleshooting: firewall priority and deny-rule shadowing')] },
      { title: 'The same ideas on Oracle Cloud', steps: [notes('ocif', 'network', 'VCNs, subnets, gateways and security lists'), lab('oci-lab1', 'A VCN with subnets'), lab('oci-lab3', 'A web server behind a security list'), lab('oci-lab7', 'Multi-tier VCN with security lists and network security groups'), lab('oci-lab10', 'Troubleshooting: missing route and security list rule')] },
      { title: 'Checkpoint', steps: [check('saa', 4, 'Answer 4 Solutions Architect questions correctly'), check('az104', 3, 'Answer 3 Azure Administrator questions correctly')] },
    ] },
  { id: 'load-balancing', title: 'Load Balancing, TLS and Outage Troubleshooting', level: 'Intermediate', minutes: 260, clouds: ['aws', 'azure', 'gcp', 'oci'],
    summary: 'DNS, HTTPS certificates, web firewalls and health checks, then real outage labs where a load-balanced site is down.',
    modules: [
      { title: 'From DNS name to server', steps: [notes('saa', 'network', 'DNS, load balancers and health checks'), lab('lab7', 'Website from DNS to server, with a planted fault')] },
      { title: 'When production is down', steps: [lab('lab12', 'Capstone: production is down')] },
      { title: 'Outages on the other clouds', steps: [lab('azure-lab6', 'Troubleshooting: a load-balanced site is down'), lab('gcp-lab6', 'Fix the broken load balancer'), lab('oci-lab6', 'Fix the broken load balancer')] },
      { title: 'Senior outage capstones', steps: [lab('azure-lab12', 'Senior capstone: production outage on Azure'), lab('gcp-lab12', 'Senior capstone: production outage on Google Cloud'), lab('oci-lab12', 'Senior capstone: production outage on Oracle Cloud')] },
      { title: 'Operations view', steps: [notes('soa', 'network', 'DNS, load balancer errors and private internet access'), notes('soa', 'wellarch', 'Monitoring, logs and alarms')] },
      { title: 'Checkpoint', steps: [check('soa', 5, 'Answer 5 CloudOps Engineer questions correctly'), check('saa', 4, 'Answer 4 Solutions Architect questions correctly')] },
    ] },
  { id: 'iam-zero-trust', title: 'IAM, Least Privilege and Zero Trust', level: 'Intermediate', minutes: 280, clouds: ['aws', 'azure', 'gcp', 'oci'],
    summary: 'Policies, roles, managed identities, service accounts and compartments, plus secrets and keys in Key Vault, Secret Manager and Vault.',
    modules: [
      { title: 'Least privilege on AWS', steps: [notes('scs', 'security', 'IAM boundaries, logging, keys and data protection'), lab('lab4', 'IAM roles, least privilege and STS'), lab('lab8', 'Private S3 access and least privilege')] },
      { title: 'Managed identities and Key Vault on Azure', steps: [notes('az500', 'security', 'Entra ID, RBAC, managed identities and Key Vault'), lab('azure-lab5', 'Managed identity and least privilege'), lab('azure-lab4', 'Key Vault: store and rotate a secret'), lab('azure-lab9', 'Private storage and managed identity least privilege')] },
      { title: 'Service accounts and Secret Manager on Google Cloud', steps: [notes('pcse', 'security', 'IAM, service accounts, Secret Manager and KMS'), lab('gcp-lab5', 'Service accounts and least privilege'), lab('gcp-lab4', 'Secret Manager: store and rotate a password'), lab('gcp-lab9', 'Zero-trust secrets and service account isolation')] },
      { title: 'Compartments, policies and Vault on Oracle Cloud', steps: [notes('ocisec', 'security', 'Compartments, policies, dynamic groups and Vault'), lab('oci-lab5', 'Compartments and policies'), lab('oci-lab4', 'Vault and secrets'), lab('oci-lab9', 'Compartment isolation, vault secrets and private Object Storage')] },
      { title: 'Checkpoint', steps: [check('scs', 5, 'Answer 5 Security Specialty questions correctly'), check('az500', 3, 'Answer 3 Azure Security Engineer questions correctly')] },
    ] },
  { id: 'terraform', title: 'Terraform from Scratch', level: 'Beginner', minutes: 220, clouds: ['aws', 'azure', 'gcp', 'oci'],
    summary: 'Init, plan, apply and destroy, then state, drift and modules, with real Terraform labs and Terraform Associate (TA-003) practice.',
    modules: [
      { title: 'The core workflow', steps: [notes('tf003', 'terraform', 'Infrastructure as code, providers, workflow, state and modules'), lab('lab1', 'Your first Terraform build: init, plan and apply')] },
      { title: 'State, drift and destroy', steps: [lab('lab6', 'Multi-tier build, drift and destroy')] },
      { title: 'Terraform on the other clouds', steps: [lab('azure-lab1', 'Azure: resource group, virtual network and subnets'), lab('gcp-lab1', 'Google Cloud: a global VPC with subnets'), lab('oci-lab1', 'Oracle Cloud: a VCN with subnets')] },
      { title: 'State, drift and lifecycle on the other clouds', steps: [lab('azure-lab11', 'Terraform drift and safe lifecycle changes'), lab('gcp-lab11', 'Terraform state, drift and clean teardown'), lab('oci-lab11', 'Terraform lifecycle and resource convergence on OCI')] },
      { title: 'Checkpoint', steps: [check('tf003', 8, 'Answer 8 Terraform Associate questions correctly')] },
    ] },
  { id: 'hybrid', title: 'Hybrid and Enterprise Networking', level: 'Advanced', minutes: 300, clouds: ['aws', 'azure', 'gcp', 'oci'],
    summary: 'Transit hubs, peering, overlapping CIDR ranges and private endpoints, with the networking specialty exams of all four clouds.',
    modules: [
      { title: 'Peering and overlapping ranges', steps: [notes('ans', 'network', 'Transit Gateway, peering, hybrid DNS and private endpoints'), lab('lab11', 'VPC peering and overlapping ranges')] },
      { title: 'Private access to services', steps: [lab('lab8', 'Private S3 access and least privilege'), notes('az700', 'network', 'Peering, hub-and-spoke, ExpressRoute and Private Link')] },
      { title: 'Enterprise networks on Google Cloud and Oracle Cloud', steps: [notes('pcne', 'network', 'Shared VPC, Cloud Router, interconnect and load balancing'), notes('ocinet', 'network', 'DRG, peering, FastConnect and VPN'), lab('azure-lab8', 'Hub-and-spoke peering and overlapping ranges'), lab('gcp-lab8', 'Multi-region VPC subnets and non-overlapping ranges'), lab('oci-lab8', 'Multi-subnet VCN routing and CIDR planning')] },
      { title: 'Checkpoint', steps: [check('ans', 5, 'Answer 5 Advanced Networking questions correctly'), check('az700', 4, 'Answer 4 Azure Network Engineer questions correctly'), check('pcne', 4, 'Answer 4 Cloud Network Engineer questions correctly'), check('ocinet', 4, 'Answer 4 OCI Networking questions correctly')] },
    ] },
  { id: 'multicloud', title: 'Multi-Cloud Architect Track', level: 'Advanced', minutes: 320, clouds: ['aws', 'azure', 'gcp', 'oci'],
    summary: 'Use the Cross-cloud translator, then build the same kind of network, storage and identity on AWS, Azure, Google Cloud and Oracle Cloud.',
    modules: [
      { title: 'Translate between clouds', steps: [{ kind: 'sheet', title: 'Compare services, commands and Terraform resources in the Cross-cloud translator' }, notes('pca', 'wellarch', 'Architecture choices and reliability on Google Cloud')] },
      { title: 'Networks side by side', steps: [lab('lab1', 'AWS: VPC and subnet'), lab('azure-lab1', 'Azure: virtual network and subnets'), lab('gcp-lab1', 'Google Cloud: global VPC'), lab('oci-lab1', 'Oracle Cloud: VCN')] },
      { title: 'Storage side by side', steps: [lab('lab2', 'AWS: S3 bucket and versioning'), lab('azure-lab2', 'Azure: storage account and redundancy'), lab('gcp-lab2', 'Google Cloud: versions and lifecycle'), lab('oci-lab2', 'Oracle Cloud: private buckets')] },
      { title: 'Identity side by side', steps: [lab('lab4', 'AWS: IAM roles'), lab('azure-lab5', 'Azure: managed identity'), lab('gcp-lab5', 'Google Cloud: service accounts'), lab('oci-lab5', 'Oracle Cloud: compartments and policies')] },
      { title: 'Checkpoint', steps: [check('pca', 4, 'Answer 4 Professional Cloud Architect questions correctly'), check('ocia', 4, 'Answer 4 OCI Architect Associate questions correctly'), check('az104', 3, 'Answer 3 Azure Administrator questions correctly')] },
    ] },
  { id: 'finops', title: 'FinOps & Cloud Cost Optimization', level: 'Intermediate', minutes: 240, clouds: ['aws', 'azure', 'gcp', 'oci'],
    summary: 'FinOps principles, personas, tagging, showback and chargeback, commitment discounts and waste cleanup, then FOCUS columns for comparing cost across clouds.',
    modules: [
      { title: 'Understand usage, cost and allocation', steps: [notes('focp', 'finops', 'FinOps principles, personas, domains and the Inform, Optimize and Operate phases'), notes('focp', 'allocation', 'Tagging, cost allocation, showback and chargeback'), lab('lab2', 'Store files and see how storage lifecycle affects cost')] },
      { title: 'Optimize usage and remove waste', steps: [notes('focp', 'billing', 'Commitment discounts, anomaly detection and idle cleanup'), notes('focp', 'storage', 'Lifecycle rules for data that is no longer read'), notes('focp', 'compute', 'Rightsizing and scheduling idle servers'), lab('gcp-lab2', 'Google Cloud: object versions and lifecycle'), lab('lab6', 'Multi-tier build, drift and clean destroy')] },
      { title: 'Lifecycle and cleanup on the other clouds', steps: [lab('azure-lab11', 'Azure: Terraform drift and safe lifecycle changes'), lab('gcp-lab11', 'Google Cloud: Terraform state, drift and clean teardown'), lab('oci-lab11', 'Oracle Cloud: Terraform lifecycle and resource convergence'), lab('oci-lab5', 'Oracle Cloud: compartments and policies for cost ownership')] },
      { title: 'FOCUS: one cost schema for every cloud', steps: [notes('focus', 'focus', 'FOCUS cost columns, charge and pricing classes, time windows and resource taxonomy'), notes('focus', 'allocation', 'Normalized tags across AWS, Azure, Google Cloud and OCI billing exports')] },
      { title: 'Checkpoint', steps: [check('focp', 6, 'Answer 6 FinOps Practitioner questions correctly'), check('focus', 6, 'Answer 6 FOCUS Analyst questions correctly')] },
    ] },
];

const CLOUD_LABEL = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', oci: 'Oracle Cloud' };
const examQuestions = (exam) => QUESTIONS.filter((q) => q.exam === exam);

/** Progress of one course from the workspace progress: labs with done flags, exam answers, and the clouds this server has. */
export function courseProgress(course, { labs = [], answers = {}, clouds = ['aws', 'azure', 'gcp', 'oci'] } = {}) {
  const byLab = new Map(labs.map((l) => [l.id, l]));
  const steps = course.modules.flatMap((m) => m.steps).map((s) => {
    if (s.kind === 'lab') {
      const off = !clouds.includes(cloudOf(s.lab));
      return { ...s, off, done: !off && !!byLab.get(s.lab)?.done, counted: !off };
    }
    if (s.kind === 'notes') {
      const ids = examQuestions(s.exam).filter((q) => !s.topic || q.topic === s.topic).map((q) => q.id);
      return { ...s, done: ids.some((id) => answers[id]), counted: true };
    }
    if (s.kind === 'exam') {
      const right = examQuestions(s.exam).filter((q) => answers[q.id]?.ok).length;
      return { ...s, right, done: right >= s.need, counted: true };
    }
    return { ...s, done: false, counted: false, optional: true };
  });
  const counted = steps.filter((s) => s.counted), done = counted.filter((s) => s.done).length;
  return { steps, done, total: counted.length, percent: counted.length ? Math.round((100 * done) / counted.length) : 0 };
}

/** The Courses view: seven guided courses with live progress and buttons that open labs, notes and exams. */
export function coursesPage(el, { api, guard, openLab, openNotes, openExam, openSheet, clouds, openRosetta, workspace }) {
  let data = { labs: [], exam: { answers: {} } }, open = readOpen();
  function readOpen() { try { return localStorage.getItem('cptCourse') ?? COURSES[0].id; } catch { return COURSES[0].id; } }
  const enabled = () => clouds?.() || ['aws'];

  function stepRow(s) {
    const state = s.done ? '<span class="good">Done</span>' : s.off ? '<span class="warn">Cloud off</span>' : s.optional ? '<span class="dim">Optional</span>' : '<span class="dim">To do</span>';
    let action = '';
    if (s.kind === 'lab') action = s.off ? `<span class="dim">${CLOUD_LABEL[cloudOf(s.lab)]} is not enabled on this server. The notes and questions still work.</span>` : `<button data-course-lab="${s.lab}">Open Lab</button>`;
    if (s.kind === 'notes') action = `<button data-course-notes="${s.exam}" data-topic="${s.topic || ''}">Read Notes</button>`;
    if (s.kind === 'exam') action = `<button data-course-exam="${s.exam}">Practice Exam</button><span class="dim">${Math.min(s.right, s.need)} of ${s.need} correct so far</span>`;
    if (s.kind === 'sheet') action = '<button data-course-sheet>Open translator</button>';
    const label = s.kind === 'lab' ? `${esc(s.title)} <span class="dim">(${esc(labName(s.lab))})</span>` : s.kind === 'exam' ? `${esc(s.title)} <span class="dim">(${esc(EXAMS[s.exam].code)})</span>` : esc(s.title);
    return `<li class="courseStep ${s.done ? 'done' : ''}" data-step="${s.kind}"><span class="stepState">${state}</span><span class="stepText">${label}</span><span class="stepActions">${action}</span></li>`;
  }

  function card(course) {
    const p = courseProgress(course, { labs: data.labs, answers: data.exam?.answers || {}, clouds: enabled() });
    const expanded = open === course.id;
    let at = 0;
    const modules = course.modules.map((m, mi) => `<section class="courseModule"><h4>${mi + 1}. ${esc(m.title)}</h4><ol class="courseSteps">${m.steps.map(() => stepRow(p.steps[at++])).join('')}</ol></section>`).join('');
    return `<article class="course ${expanded ? 'open' : ''}" data-course="${course.id}"><button class="courseHead" data-toggle="${course.id}" aria-expanded="${expanded}"><span class="courseTitle">${esc(course.title)}</span><span class="badge">${esc(course.level)}</span><span class="dim">About ${Math.round(course.minutes / 60)} hours</span><span class="clouds">${course.clouds.map((c) => `<span class="cloudTag ${enabled().includes(c) ? '' : 'off'}">${CLOUD_LABEL[c]}</span>`).join('')}</span><span class="courseCount mono">${p.done}/${p.total} steps completed</span></button>
      <div class="bar courseBar" role="progressbar" aria-valuenow="${p.percent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p.percent}%"></i></div><p class="dim courseSummary">${esc(course.summary)}</p>
      <div class="courseBody" ${expanded ? '' : 'hidden'}>${modules}</div></article>`;
  }

  function draw() {
    el.innerHTML = `<div class="certHead"><h2>Courses</h2><div class="row courseTools"><button type="button" id="rosettaOpen" class="ghost">Rosetta Stone</button><button type="button" id="exportReport" class="ghost">Export Progress Report</button></div><p class="dim">Guided paths that mix study notes, hands-on labs and practice questions. Progress comes from your lab and Cert Prep results in this workspace. A reading step counts as done once you have tried a practice question on that exam topic.</p></div><div class="courses">${COURSES.map(card).join('')}</div>`;
    for (const b of el.querySelectorAll('[data-toggle]')) b.onclick = () => { open = open === b.dataset.toggle ? '' : b.dataset.toggle; try { localStorage.setItem('cptCourse', open); } catch {} draw(); };
    for (const b of el.querySelectorAll('[data-course-lab]')) b.onclick = guard(() => openLab(b.dataset.courseLab));
    for (const b of el.querySelectorAll('[data-course-notes]')) b.onclick = () => openNotes(b.dataset.courseNotes, b.dataset.topic);
    for (const b of el.querySelectorAll('[data-course-exam]')) b.onclick = () => openExam(b.dataset.courseExam);
    for (const b of el.querySelectorAll('[data-course-sheet]')) b.onclick = () => openSheet();
    const rb = el.querySelector('#rosettaOpen'); if (rb) rb.onclick = () => openRosetta?.();
    const eb = el.querySelector('#exportReport'); if (eb) eb.onclick = guard(() => downloadReport(data, workspace?.() || 'workspace', enabled()));
  }
  return { show: guard(async () => { data = await api('/progress'); draw(); }) };
}
