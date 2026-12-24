// Works out which IAM permission an AWS API call needs, by reading the HTTP request the AWS CLI sends.
// Used by "Run as", which refuses calls the chosen role or user is not allowed to make.
const S3_SUB = { acl: 'Acl', policy: 'BucketPolicy', versioning: 'BucketVersioning', website: 'BucketWebsite', publicAccessBlock: 'BucketPublicAccessBlock', encryption: 'EncryptionConfiguration', lifecycle: 'LifecycleConfiguration', cors: 'BucketCORS', logging: 'BucketLogging', notification: 'BucketNotification', location: 'BucketLocation', replication: 'ReplicationConfiguration', ownershipControls: 'BucketOwnershipControls', 'object-lock': 'BucketObjectLockConfiguration' };
const S3_DELETE = { policy: 's3:DeleteBucketPolicy', website: 's3:DeleteBucketWebsite', tagging: 's3:PutBucketTagging' };
const enc = decodeURIComponent;

export function requestAction({ method, url, headers, body, account, region = 'us-east-1' }) {
  const service = /Credential=[^/]+\/\d+\/[^/]+\/([\w-]+)\//.exec(headers.authorization || '')?.[1] || '';
  const u = new URL(url, 'http://x'), arn = (svc, rest) => 'arn:aws:' + svc + ':' + region + ':' + account + ':' + rest, text = body?.length < 1_000_000 ? body.toString('utf8') : '';
  const target = headers['x-amz-target'];
  if (service === 's3') return s3(method, u, headers);
  if (target) {
    const op = target.split('.').pop(); let j = {}; try { j = JSON.parse(text || '{}'); } catch { /* not JSON */ }
    const one = (action, resource) => ({ proto: 'json', calls: [{ action, resource }] });
    if (service === 'dynamodb') { const tables = j.TableName ? [j.TableName] : Object.keys(j.RequestItems || {}); return { proto: 'json', calls: (tables.length ? tables : [null]).map((n) => ({ action: 'dynamodb:' + op, resource: !n ? '*' : n.startsWith('arn:') ? n : arn('dynamodb', 'table/' + n) })) }; }
    if (service === 'sqs') { const n = j.QueueName || j.QueueUrl?.split('/').pop(); return one('sqs:' + op.replace(/Batch$/, ''), n && op !== 'ListQueues' ? arn('sqs', n) : j.SourceArn || '*'); }
    if (service === 'logs') { const n = j.logGroupName || j.logGroupIdentifier; return one('logs:' + op, n && op !== 'DescribeLogGroups' ? (n.startsWith('arn:') ? n : arn('logs', 'log-group:' + n + ':' + (j.logStreamName ? 'log-stream:' + j.logStreamName : '*'))) : '*'); }
    if (service === 'secretsmanager') { const n = j.SecretId || j.Name; return one('secretsmanager:' + op, !n ? '*' : n.startsWith('arn:') ? n : arn('secretsmanager', 'secret:' + n)); }
    if (service === 'ssm') { const n = j.Name || j.Names?.[0] || j.Path; return one('ssm:' + op, n ? arn('ssm', 'parameter/' + n.replace(/^\//, '')) : '*'); }
    if (service === 'kms') return one('kms:' + op, j.KeyId ? (j.KeyId.startsWith('arn:') ? j.KeyId : arn('kms', (j.KeyId.startsWith('alias/') ? '' : 'key/') + j.KeyId)) : '*');
    if (['acm', 'wafv2', 'events'].includes(service)) return one(service + ':' + op, j.CertificateArn || j.ARN || j.WebACLArn || '*');
    return null;
  }
  const form = new URLSearchParams(method === 'POST' ? text : u.search), op = form.get('Action');
  if (op) {
    const svc = { elasticloadbalancing: 'elasticloadbalancing', monitoring: 'cloudwatch' }[service] || service, one = (resource) => ({ proto: svc === 'ec2' ? 'ec2' : 'query', op, calls: [{ action: svc + ':' + op, resource }] });
    if (svc === 'ec2') {
      const ids = [...form].filter(([k]) => /^InstanceId\.\d+$/.test(k)).map(([, v]) => v);
      if (ids.length && /^(Start|Stop|Reboot|Terminate)Instances$/.test(op)) return { proto: 'ec2', op, calls: ids.map((i) => ({ action: 'ec2:' + op, resource: arn('ec2', 'instance/' + i) })) };
      if (form.get('GroupId') && !/^Describe/.test(op)) return one(arn('ec2', 'security-group/' + form.get('GroupId')));
      return one('*');
    }
    if (svc === 'sts') return one(form.get('RoleArn') || '*');
    if (svc === 'sns') return one(form.get('TopicArn') || form.get('TargetArn') || (form.get('Name') ? arn('sns', form.get('Name')) : '*'));
    if (svc === 'iam') { const g = (k) => form.get(k), iam = (r) => 'arn:aws:iam::' + account + ':' + r; return one(g('RoleName') ? iam('role/' + g('RoleName')) : g('UserName') ? iam('user/' + g('UserName')) : g('PolicyArn') || (g('PolicyName') ? iam('policy/' + g('PolicyName')) : '*')); }
    return one([...form].find(([, v]) => v.startsWith('arn:aws:'))?.[1] || '*');
  }
  if (service === 'lambda') {
    const m = /^\/[\d-]+\/(functions|event-source-mappings)\/?([^/]*)\/?([^/]*)/.exec(enc(u.pathname)); if (!m) return null;
    const [, kind, raw, sub] = m, name = raw.split(':').pop(), one = (a, r) => ({ proto: 'rest', calls: [{ action: 'lambda:' + a, resource: r || '*' }] });
    if (kind !== 'functions') return one(({ GET: 'List', POST: 'Create', PUT: 'Update', DELETE: 'Delete' })[method] + 'EventSourceMapping' + (method === 'GET' ? 's' : ''));
    if (!name) return one(method === 'GET' ? 'ListFunctions' : 'CreateFunction');
    const verb = sub === 'invocations' ? 'InvokeFunction' : sub === 'configuration' ? (method === 'GET' ? 'GetFunctionConfiguration' : 'UpdateFunctionConfiguration') : sub === 'code' ? 'UpdateFunctionCode' : sub === 'policy' ? (method === 'GET' ? 'GetPolicy' : 'AddPermission') : ({ GET: 'GetFunction', DELETE: 'DeleteFunction' })[method];
    return verb ? one(verb, arn('lambda', 'function:' + name)) : null;
  }
  if (service === 'route53') {
    const m = /^\/[\d-]+\/hostedzone\/?([^/]*)\/?(rrset)?/.exec(u.pathname); if (!m) return null; const z = 'arn:aws:route53:::hostedzone/' + m[1];
    return { proto: 'query', calls: [{ action: 'route53:' + (m[2] ? (method === 'GET' ? 'ListResourceRecordSets' : 'ChangeResourceRecordSets') : m[1] ? (method === 'DELETE' ? 'DeleteHostedZone' : 'GetHostedZone') : method === 'GET' ? 'ListHostedZones' : 'CreateHostedZone'), resource: m[1] ? z : '*' }] };
  }
  return null;
}

function s3(method, u, headers) {
  const [, bucket, ...rest] = u.pathname.split('/'), key = enc(rest.join('/')), q = u.searchParams, sub = [...q.keys()].find((k) => S3_SUB[k] || ['tagging', 'versions', 'uploads', 'delete'].includes(k));
  const B = 'arn:aws:s3:::' + bucket, one = (action, resource, context) => ({ proto: 's3', calls: [{ action, resource, context }] });
  if (!bucket) return one('s3:ListAllMyBuckets', '*');
  const read = method === 'GET' || method === 'HEAD';
  if (!key) {
    if (sub === 'versions') return one('s3:ListBucketVersions', B);
    if (sub === 'uploads') return one('s3:ListBucketMultipartUploads', B);
    if (sub === 'delete') return one('s3:DeleteObject', B + '/*');
    if (sub === 'tagging') return one(read ? 's3:GetBucketTagging' : 's3:PutBucketTagging', B);
    if (sub) return one(method === 'DELETE' && S3_DELETE[sub] ? S3_DELETE[sub] : 's3:' + (read ? 'Get' : 'Put') + (sub === 'acl' ? 'BucketAcl' : S3_SUB[sub]), B);
    return one({ GET: 's3:ListBucket', HEAD: 's3:ListBucket', PUT: 's3:CreateBucket', DELETE: 's3:DeleteBucket' }[method] || 's3:ListBucket', B, { 's3:prefix': q.get('prefix') || undefined, 's3:delimiter': q.get('delimiter') || undefined });
  }
  const O = B + '/' + key, v = q.has('versionId') ? 'Version' : '';
  if (sub === 'tagging') return one('s3:' + (read ? 'Get' : method === 'DELETE' ? 'Delete' : 'Put') + 'Object' + v + 'Tagging', O);
  if (sub === 'acl') return one('s3:' + (read ? 'Get' : 'Put') + 'Object' + v + 'Acl', O);
  if (read) return one('s3:GetObject' + v, O);
  if (method === 'DELETE') return one('s3:DeleteObject' + v, O);
  const from = headers['x-amz-copy-source'], calls = [{ action: 's3:PutObject', resource: O }];
  if (from) calls.unshift({ action: 's3:GetObject', resource: 'arn:aws:s3:::' + enc(from).replace(/^\//, '').split('?')[0] });
  return { proto: 's3', calls };
}

const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** A denial in the format of the service that was called, so the AWS CLI prints it like the real thing. */
export function denial(proto, message) {
  if (proto === 's3') return { status: 403, type: 'application/xml', body: '<?xml version="1.0"?><Error><Code>AccessDenied</Code><Message>' + xml(message) + '</Message></Error>' };
  if (proto === 'ec2') return { status: 403, type: 'text/xml', body: '<?xml version="1.0"?><Response><Errors><Error><Code>UnauthorizedOperation</Code><Message>You are not authorized to perform this operation. ' + xml(message) + '</Message></Error></Errors><RequestID>cpt</RequestID></Response>' };
  if (proto === 'query') return { status: 403, type: 'text/xml', body: '<?xml version="1.0"?><ErrorResponse><Error><Type>Sender</Type><Code>AccessDenied</Code><Message>' + xml(message) + '</Message></Error><RequestId>cpt</RequestId></ErrorResponse>' };
  return { status: proto === 'rest' ? 403 : 400, type: 'application/x-amz-json-1.0', headers: { 'x-amzn-errortype': 'AccessDeniedException' }, body: JSON.stringify({ __type: 'AccessDeniedException', message, Message: message }) };
}
export const callerIdentity = (who, account) => ({ status: 200, type: 'text/xml', body: '<GetCallerIdentityResponse xmlns="https://sts.amazonaws.com/doc/2011-06-15/"><GetCallerIdentityResult><Arn>' + xml(who) + '</Arn><UserId>' + (who.includes('assumed-role') ? 'AROASIMULATED0000000:packet-tracer' : 'AIDASIMULATED00000000') + '</UserId><Account>' + account + '</Account></GetCallerIdentityResult><ResponseMetadata><RequestId>cpt</RequestId></ResponseMetadata></GetCallerIdentityResponse>' });
