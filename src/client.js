import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { privateKeyToAccount } from 'viem/accounts';
import { getAddress } from 'viem';

export const DEFAULT_BASE_URL = 'https://base.valueriver.xyz';
export const BASE_CHAIN_ID = 8453;
export const BASE_USDC_CONTRACT = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

const EIP3009_TYPES = {
  TransferWithAuthorization: [
    { name: 'from', type: 'address' },
    { name: 'to', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' },
    { name: 'validBefore', type: 'uint256' },
    { name: 'nonce', type: 'bytes32' }
  ]
};

export function encodeBase64Json(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');
}

export function decodeBase64Json(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return JSON.parse(Buffer.from(raw.trim(), 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

const cleanBaseUrl = (baseUrl) => String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');

const normalizePrivateKey = (key) => {
  const raw = String(key || '').trim();
  if (!raw) throw new Error('Missing Base wallet private key (pass --key or set VALUERIVER_PRIVATE_KEY)');
  const prefixed = raw.startsWith('0x') ? raw : `0x${raw}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(prefixed)) {
    throw new Error('Invalid private key format (expected 32-byte hex)');
  }
  return prefixed;
};

/**
 * Fetch the live x402 discovery catalog from `/.well-known/x402`.
 */
export async function listWorks({ baseUrl = DEFAULT_BASE_URL, fetchImpl = fetch } = {}) {
  const url = `${cleanBaseUrl(baseUrl)}/.well-known/x402`;
  const res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Catalog request failed (${res.status})`);
  return res.json();
}

/**
 * Fetch the live HTTP 402 PaymentRequired challenge and FIFO relay details for a work.
 */
export async function inspectWork(workId, { baseUrl = DEFAULT_BASE_URL, fetchImpl = fetch } = {}) {
  if (!workId) throw new Error('workId is required');
  const url = `${cleanBaseUrl(baseUrl)}/api/x402/works/${encodeURIComponent(workId)}`;
  const res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
  const body = await res.json().catch(() => ({}));
  const headerRaw = res.headers.get('PAYMENT-REQUIRED');
  const paymentRequired = decodeBase64Json(headerRaw) || (res.status === 402 ? body : null);
  return {
    status: res.status,
    url,
    paymentRequired,
    body
  };
}

/**
 * Sign a real x402 v2 EIP-3009 TransferWithAuthorization payload locally with a Base wallet private key.
 * Private keys never leave the local process.
 */
export async function signX402Payment({ privateKey, paymentRequired, nowSec = Math.floor(Date.now() / 1000) }) {
  const account = privateKeyToAccount(normalizePrivateKey(privateKey));
  const requirement = paymentRequired?.accepts?.[0];
  if (!requirement) throw new Error('Invalid paymentRequired envelope: missing accepts[0]');

  const from = getAddress(account.address);
  const to = getAddress(requirement.payTo);
  const value = BigInt(requirement.amount);
  const timeout = Number(requirement.maxTimeoutSeconds || 120);
  const validAfter = BigInt(Math.max(0, nowSec - 60));
  const validBefore = BigInt(nowSec + Math.max(60, timeout));
  const nonce = `0x${randomBytes(32).toString('hex')}`;

  const signature = await account.signTypedData({
    domain: {
      name: requirement.extra?.name || 'USD Coin',
      version: requirement.extra?.version || '2',
      chainId: BASE_CHAIN_ID,
      verifyingContract: getAddress(requirement.asset || BASE_USDC_CONTRACT)
    },
    types: EIP3009_TYPES,
    primaryType: 'TransferWithAuthorization',
    message: {
      from,
      to,
      value,
      validAfter,
      validBefore,
      nonce
    }
  });

  const builderCode = paymentRequired?.extensions?.['builder-code']?.info?.a;
  const paymentPayload = {
    x402Version: 2,
    accepted: requirement,
    ...(builderCode ? { extensions: { 'builder-code': { info: { a: builderCode } } } } : {}),
    payload: {
      signature,
      authorization: {
        from,
        to,
        value: value.toString(),
        validAfter: validAfter.toString(),
        validBefore: validBefore.toString(),
        nonce
      }
    }
  };

  return {
    payer: from,
    payTo: to,
    amount: value.toString(),
    paymentPayload,
    headerValue: encodeBase64Json(paymentPayload)
  };
}

/**
 * Purchase and unlock a Base x402 work, optionally writing the unlocked markdown body and attachments to `outDir`.
 */
export async function buyWork(workId, { privateKey, baseUrl = DEFAULT_BASE_URL, outDir, fetchImpl = fetch } = {}) {
  const origin = cleanBaseUrl(baseUrl);
  const inspection = await inspectWork(workId, { baseUrl: origin, fetchImpl });
  if (inspection.status !== 402 || !inspection.paymentRequired) {
    throw new Error(`Expected HTTP 402 for work ${workId}, got ${inspection.status}: ${JSON.stringify(inspection.body)}`);
  }

  const signed = await signX402Payment({ privateKey, paymentRequired: inspection.paymentRequired });
  const res = await fetchImpl(inspection.url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'PAYMENT-SIGNATURE': signed.headerValue
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`x402 purchase failed (${res.status}): ${data?.error || JSON.stringify(data)}`);
  }

  const savedFiles = [];
  if (outDir) {
    const resolvedOut = path.resolve(outDir);
    await mkdir(resolvedOut, { recursive: true });
    if (data?.content?.body) {
      const bodyPath = path.join(resolvedOut, 'CONTENT.md');
      await writeFile(bodyPath, data.content.body, 'utf8');
      savedFiles.push(bodyPath);
    }
    const allFiles = [...(data?.content?.attachments || []), ...(data?.content?.images || [])];
    for (const file of allFiles) {
      if (!file?.url || !file?.name) continue;
      const safeName = path.basename(String(file.name)).replace(/[^\w.-]/g, '_');
      const fileRes = await fetchImpl(file.url, {
        headers: data.accessToken ? { Authorization: `Bearer ${data.accessToken}` } : {}
      });
      if (!fileRes.ok) continue;
      const buf = Buffer.from(await fileRes.arrayBuffer());
      const dest = path.join(resolvedOut, safeName);
      await writeFile(dest, buf);
      savedFiles.push(dest);
    }
  }

  return {
    ...data,
    savedFiles
  };
}

/**
 * Authenticate a Base wallet via EIP-191 signature and publish a digital work as a live 0%-fee HTTP 402 endpoint.
 */
export async function publishWork({
  privateKey,
  baseUrl = DEFAULT_BASE_URL,
  title,
  summary,
  preview = '',
  body = '',
  filePaths = [],
  unitPriceUsdc = 1,
  shares = 10,
  fetchImpl = fetch
} = {}) {
  const origin = cleanBaseUrl(baseUrl);
  const account = privateKeyToAccount(normalizePrivateKey(privateKey));
  if (!title || !summary) throw new Error('Both title and summary are required');
  const unitPrice = Number(unitPriceUsdc);
  const totalShares = Number(shares);
  if (!Number.isFinite(unitPrice) || unitPrice < 1) throw new Error('unitPriceUsdc must be >= 1');
  if (!Number.isInteger(totalShares) || totalShares < 1) throw new Error('shares must be an integer >= 1');

  // 1. Request single-use EIP-191 wallet login challenge
  const nonceRes = await fetchImpl(`${origin}/api/auth/wallet/nonce`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address: account.address })
  });
  const nonceData = await nonceRes.json().catch(() => ({}));
  if (!nonceRes.ok || !nonceData.challenge || !nonceData.message) {
    throw new Error(`Wallet nonce failed (${nonceRes.status}): ${nonceData?.error || 'unknown'}`);
  }

  // 2. Sign locally and exchange for a revocable API Bearer token
  const signature = await account.signMessage({ message: nonceData.message });
  const verifyRes = await fetchImpl(`${origin}/api/auth/wallet/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      address: account.address,
      signature,
      challenge: nonceData.challenge,
      returnToken: true
    })
  });
  const verifyData = await verifyRes.json().catch(() => ({}));
  if (!verifyRes.ok || !verifyData.token) {
    throw new Error(`Wallet sign-in failed (${verifyRes.status}): ${verifyData?.error || 'unknown'}`);
  }

  // 3. Build multipart payload and publish
  const form = new FormData();
  form.set('title', String(title).trim());
  form.set('summary', String(summary).trim());
  if (preview) form.set('preview', String(preview));
  if (body) form.set('body', String(body));
  const totalValue = Number((unitPrice * totalShares).toFixed(6));
  form.set('unitPrice', String(unitPrice));
  form.set('totalValue', String(totalValue));

  for (const fp of filePaths) {
    const resolved = path.resolve(fp);
    const bytes = await readFile(resolved);
    const name = path.basename(resolved);
    form.append('attachments', new File([bytes], name, { type: 'application/octet-stream' }));
  }

  const pubRes = await fetchImpl(`${origin}/api/works`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${verifyData.token}` },
    body: form
  });
  const pubData = await pubRes.json().catch(() => ({}));
  if (!pubRes.ok || !pubData.id) {
    throw new Error(`Publish failed (${pubRes.status}): ${pubData?.error || JSON.stringify(pubData)}`);
  }

  return {
    id: pubData.id,
    creator: account.address,
    webUrl: `${origin}/works/${encodeURIComponent(pubData.id)}`,
    x402Url: `${origin}/api/x402/works/${encodeURIComponent(pubData.id)}`,
    catalogUrl: `${origin}/.well-known/x402`
  };
}
