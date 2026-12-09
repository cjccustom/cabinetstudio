// Fictional single-owner fixture. All private material stays in the supplied local directory.
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packSelected, readJSON } from '../adapter.mjs';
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
const map = readJSON(join(fixtures, 'desktop-export-map.json'));
const scope = {organizationID: 'fictional-device-lab', projectAuthority: map.authority, projectID: design.projectId};
const actorID = 'fictional-owner';
const lab = new DurableSyncLab(join(directory, 'database'), {signer, authorityDirectory: join(directory, 'authority')});
try {
  const issue = join(directory, 'fictional-issue.csx');
  if (!existsSync(issue)) {
    lab.provision({accounts: [{organization: scope.organizationID, actor: actorID}],
      projects: [{organization: scope.organizationID, ...scope, members: [{actor: actorID, role: 'owner'}]}]});
    packSelected(design, map, ['issued-proposal.pdf', 'issued-drawings.pdf'].map(name => join(fixtures, name)), issue);
  }
  const server = createNetworkLab(lab, {key: readFileSync(serverKey), cert: readFileSync(leaf), bindHost, port});
  const endpoint = await server.listen();
  const invites = () => {
    for (const [name, purpose] of [['desktop-work', 'work'], ['mobile-work', 'work'], ['owner-review', 'review']]) {
      writeFileSync(join(directory, name + '.json'), JSON.stringify({endpoint, scope, actorID, purpose,
        receiptSPKI: createPublicKey(signer).export({format: 'der', type: 'spki'}).toString('base64'),
        authorityCertificate: run(['x509', '-in', ca, '-outform', 'DER']).toString('base64'),
        invitation: lab.invite(scope.organizationID, actorID, purpose)}));
    }
    console.log('Wrote three five-minute invitations in the private lab directory.');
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
