import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DurableSyncLab } from './durable.mjs';

const [step, root] = process.argv.slice(2);
const at = name => join(root, name);
const write = (name, bytes) => writeFileSync(at(name), bytes, {mode: 0o600});
const spki = readFileSync(at('swift-device.spki'));
if (step === 'challenge') {
  const {privateKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  write('disposable-server.pem', privateKey.export({format: 'pem', type: 'pkcs8'}));
  const lab = new DurableSyncLab(at('enrollment-store'), {signer: privateKey});
  try {
    lab.provision({accounts: [{organization: 'fictional-swift-org', actor: 'fictional-swift-actor'}], projects: []});
    const token = lab.session('fictional-swift-org', 'fictional-swift-actor');
    write('disposable-session', token);
    write('enrollment.json', lab.enrollmentChallenge(token, spki));
  } finally { lab.close(); }
} else if (step === 'verify') {
  const signer = createPrivateKey(readFileSync(at('disposable-server.pem')));
  const lab = new DurableSyncLab(at('enrollment-store'), {signer});
  try {
    const id = lab.enroll(readFileSync(at('disposable-session'), 'utf8'), spki,
      readFileSync(at('enrollment.json')), readFileSync(at('swift-device.proof')));
    lab.session('fictional-swift-org', 'fictional-swift-actor', id);
    process.stdout.write('PASS restarted Node lab enrolled the Swift CryptoKit device proof\n');
  } finally { lab.close(); }
} else throw new Error('Unknown interop test step');
