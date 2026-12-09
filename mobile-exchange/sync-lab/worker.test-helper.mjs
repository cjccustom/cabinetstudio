import { createPrivateKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DurableSyncLab } from './durable.mjs';

const input = JSON.parse(readFileSync(0, 'utf8'));
const signer = createPrivateKey(Buffer.from(input.signer, 'base64').toString());
const lab = new DurableSyncLab(input.root, {signer, limits: input.limits, authorityDirectory: input.authorityDirectory, now: () => input.time, checkpoint: point => {
  if (point === input.kill) process.kill(process.pid, 'SIGKILL');
}});
try {
  const {token, operation, envelope, signature, offset, upload, bytes} = input;
  const result = operation === 'append'
    ? lab.append(token, upload, offset, Buffer.from(bytes, 'base64'))
    : lab[operation](token, Buffer.from(envelope, 'base64'), Buffer.from(signature, 'base64'));
  if (input.drop) process.kill(process.pid, 'SIGKILL');
  process.stdout.write(JSON.stringify({result}));
} catch (error) {
  process.stdout.write(JSON.stringify({error: error.message}));
} finally {
  lab.close();
}
