// Fictional single-owner fixture. All private material stays in the supplied local directory.
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspect, readJSON } from '../adapter.mjs';
import { workspace } from '../desktop/workspace.mjs';
import { DurableSyncLab } from './durable.mjs';
import { createNetworkLab, privateIPv4 } from './network.mjs';

const [directory, bindHost = '127.0.0.1', inputPort = '8443'] = process.argv.slice(2);
const port = Number(inputPort);
if (!directory || !isAbsolute(directory) || !privateIPv4(bindHost) ||
    !Number.isInteger(port) || port < 1024 || port > 65535 || process.argv.length > 5) {
  throw new Error('Usage: node commissioning-lab.mjs /absolute/private-lab-directory [private-interface-ip] [port]');
}
if (bindHost !== '127.0.0.1' && !Object.values(networkInterfaces()).flat().some(item => item.address === bindHost)) {
  throw new Error('The address must belong to this Mac. Use a dedicated isolated local network.');
}
process.umask(0o077);
mkdirSync(directory, {recursive: true, mode: 0o700});
const info = lstatSync(directory);
if (!info.isDirectory() || (info.mode & 0o077) !== 0) throw new Error('Use a private lab directory (0700)');
const tls = join(directory, 'tls');
mkdirSync(tls, {mode: 0o700, recursive: true});
const path = name => join(tls, name);
const run = args => execFileSync('openssl', args, {stdio: ['ignore', 'pipe', 'pipe']});
const ca = path('authority.pem'), caKey = path('authority-key.pem');
if (!existsSync(ca)) {
  run(['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes',
    '-keyout', caKey, '-out', ca, '-days', '30', '-subj', '/CN=Cabinet Fictional Lab',
    '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign']);
}
const serverKey = path('leaf-key.pem'), leaf = path('leaf.pem'), csr = path('leaf.csr');
run(['req', '-new', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes',
  '-keyout', serverKey, '-out', csr, '-subj', '/CN=Cabinet Fictional Lab']);
const extensions = path('extensions');
writeFileSync(extensions, 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\n' +
  'extendedKeyUsage=serverAuth\nsubjectAltName=IP:' + bindHost + '\n');
run(['x509', '-req', '-in', csr, '-CA', ca, '-CAkey', caKey, '-CAcreateserial',
  '-out', leaf, '-days', '2', '-extfile', extensions]);

const signerPath = join(directory, 'receipt-key.pem');
if (!existsSync(signerPath)) {
  const {privateKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  writeFileSync(signerPath, privateKey.export({format: 'pem', type: 'pkcs8'}), {flag: 'wx'});
}
const signer = createPrivateKey(readFileSync(signerPath));
const fixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
const design = readJSON(join(fixtures, 'cabinet-studio-design.json'));
const organizationID = 'fictional-device-lab';
const actorID = 'fictional-owner';
const packagePath = i => join(directory, i === 1 ? 'fictional-issue.csx' : 'fictional-issue-2.csx');
const fixtureIdentity = join(directory, 'commissioning-fixture.json');
if (!existsSync(fixtureIdentity)) {
  if (existsSync(packagePath(1))) throw new Error('Use a new directory for the two-project commissioning fixture');
  writeFileSync(fixtureIdentity, JSON.stringify({id: randomUUID()}), {flag:'wx'});
}
const batch = readJSON(fixtureIdentity).id;
function prepareWorkspace(i) {
  const folder = join(directory, 'Workspace ' + i);
  const source = join(directory, 'fictional-design-' + i + '.json');
  const projectId = 'LAB-' + batch + '-' + i;
  if (!existsSync(source)) writeFileSync(source, JSON.stringify({...design, projectId,
    name: i === 1 ? 'Lab Commissioning Kitchen' : 'Lab Commissioning Office'}), {flag:'wx'});
  mkdirSync(folder, {recursive: true, mode: 0o700});
  if (!existsSync(packagePath(i))) {
    const catalog = workspace(folder, 'catalog');
    for (const roomName of i === 1 ? ['Kitchen', 'Pantry'] : ['Office']) {
      if (!catalog.locations.some(room => room.roomName === roomName)) {
        workspace(folder, 'add-room', 'Fictional commissioning property', 'Main floor', roomName);
      }
    }
    const result = workspace(folder, 'issue-files', source, join(fixtures, 'issued-proposal.pdf'),
      join(fixtures, 'issued-drawings.pdf'));
    copyFileSync(result.path, packagePath(i));
  }
  const {project} = inspect(packagePath(i)).manifest;
  return {organizationID, projectAuthority: project.authority, projectID: project.id};
}
if (!process.env.CABINET_EXCHANGE_INDEX) process.env.CABINET_EXCHANGE_INDEX = join(directory, 'fixture-workspaces.json');
const scopes = [prepareWorkspace(1), prepareWorkspace(2)];
const [scope] = scopes;
const lab = new DurableSyncLab(join(directory, 'database'), {signer, authorityDirectory: join(directory, 'authority')});
try {
  lab.prepareFixture({organization: organizationID, actor: actorID, projects: scopes});
  const server = createNetworkLab(lab, {key: readFileSync(serverKey), cert: readFileSync(leaf), bindHost, port});
  const endpoint = await server.listen();
  const invites = () => {
    for (const [name, purpose] of [['desktop-work', 'work'], ['iphone-work', 'work'], ['ipad-work', 'work'], ['owner-review', 'review']]) {
      writeFileSync(join(directory, name + '.json'), JSON.stringify({endpoint, scope, actorID, purpose,
        receiptSPKI: createPublicKey(signer).export({format: 'der', type: 'spki'}).toString('base64'),
        authorityCertificate: run(['x509', '-in', ca, '-outform', 'DER']).toString('base64'),
        invitation: lab.invite(scope.organizationID, actorID, purpose)}));
    }
    console.log('Wrote four five-minute invitations in the private lab directory.');
  };
  invites();
  console.log('Fictional Lab listening at ' + endpoint);
  console.log('Send SIGHUP to this process to refresh invitations.');
  process.on('SIGHUP', () => {
    try { invites(); } catch (error) { console.error(error.message); }
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await server.close(); lab.close(); });
} catch (error) {
  lab.close();
  throw error;
}
