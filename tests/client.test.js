import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyTypedData, verifyMessage } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  BASE_CHAIN_ID,
  BASE_USDC_CONTRACT,
  buyWork,
  decodeBase64Json,
  encodeBase64Json,
  inspectWork,
  listWorks,
  publishWork,
  signX402Payment
} from '../src/client.js';
import { handleJsonRpc } from '../src/mcp.js';

const TEST_PK = '0x' + '11'.repeat(32);
const TEST_ACCOUNT = privateKeyToAccount(TEST_PK);
const RECIPIENT = '0x2222222222222222222222222222222222222222';

const SAMPLE_REQUIRED = {
  x402Version: 2,
  error: 'Payment required',
  resource: { url: 'https://base.valueriver.test/api/x402/works/w1', description: 'Sample', mimeType: 'application/json' },
  accepts: [
    {
      scheme: 'exact',
      network: 'eip155:8453',
      amount: '1000000',
      asset: BASE_USDC_CONTRACT,
      payTo: RECIPIENT,
      maxTimeoutSeconds: 120,
      extra: { name: 'USD Coin', version: '2' }
    }
  ],
  extensions: { 'builder-code': { info: { a: 'bc_gge2v6d8' } } }
};

test('signX402Payment produces a cryptographically valid EIP-3009 Base USDC signature', async () => {
  const signed = await signX402Payment({ privateKey: TEST_PK, paymentRequired: SAMPLE_REQUIRED, nowSec: 1798000000 });
  assert.equal(signed.payer.toLowerCase(), TEST_ACCOUNT.address.toLowerCase());
  assert.equal(signed.amount, '1000000');
  assert.equal(signed.paymentPayload.extensions['builder-code'].info.a, 'bc_gge2v6d8');

  const auth = signed.paymentPayload.payload.authorization;
  const ok = await verifyTypedData({
    address: TEST_ACCOUNT.address,
    domain: {
      name: 'USD Coin',
      version: '2',
      chainId: BASE_CHAIN_ID,
      verifyingContract: BASE_USDC_CONTRACT
    },
    types: {
      TransferWithAuthorization: [
        { name: 'from', type: 'address' },
        { name: 'to', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'validAfter', type: 'uint256' },
        { name: 'validBefore', type: 'uint256' },
        { name: 'nonce', type: 'bytes32' }
      ]
    },
    primaryType: 'TransferWithAuthorization',
    message: {
      from: auth.from,
      to: auth.to,
      value: BigInt(auth.value),
      validAfter: BigInt(auth.validAfter),
      validBefore: BigInt(auth.validBefore),
      nonce: auth.nonce
    },
    signature: signed.paymentPayload.payload.signature
  });
  assert.equal(ok, true);
});

test('listWorks, inspectWork, buyWork, publishWork and MCP stdio handler work end-to-end', async () => {
  let receivedPublishTitle = null;
  let receivedBearer = null;

  const mockFetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.pathname === '/.well-known/x402') {
      return Response.json({ protocol: 'x402', builderCode: 'bc_gge2v6d8', works: [{ id: 'w1', title: 'Ramify', priceUsdc: 1 }] });
    }
    if (u.pathname === '/api/x402/works/w1') {
      const sig = init.headers?.['PAYMENT-SIGNATURE'];
      if (!sig) {
        return new Response(JSON.stringify(SAMPLE_REQUIRED), {
          status: 402,
          headers: { 'Content-Type': 'application/json', 'PAYMENT-REQUIRED': encodeBase64Json(SAMPLE_REQUIRED) }
        });
      }
      const parsed = decodeBase64Json(sig);
      assert.equal(parsed.x402Version, 2);
      return Response.json({
        ok: true,
        work: { id: 'w1', title: 'Ramify' },
        content: { body: '# Unlocked', attachments: [] },
        accessToken: 'tok_x402'
      });
    }
    if (u.pathname === '/api/auth/wallet/nonce') {
      return Response.json({ challenge: 'ch_1', message: 'Sign in to ValueRiver' });
    }
    if (u.pathname === '/api/auth/wallet/verify') {
      const body = JSON.parse(init.body);
      const valid = await verifyMessage({ address: body.address, message: 'Sign in to ValueRiver', signature: body.signature });
      assert.equal(valid, true);
      assert.equal(body.returnToken, true);
      return Response.json({ ok: true, token: 'api_tok_123' });
    }
    if (u.pathname === '/api/works' && init.method === 'POST') {
      receivedBearer = init.headers?.Authorization;
      receivedPublishTitle = init.body.get('title');
      return Response.json({ id: 'new_work_42' });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const cat = await listWorks({ baseUrl: 'https://base.valueriver.test', fetchImpl: mockFetch });
  assert.equal(cat.works.length, 1);

  const insp = await inspectWork('w1', { baseUrl: 'https://base.valueriver.test', fetchImpl: mockFetch });
  assert.equal(insp.status, 402);

  const bought = await buyWork('w1', { privateKey: TEST_PK, baseUrl: 'https://base.valueriver.test', fetchImpl: mockFetch });
  assert.equal(bought.ok, true);
  assert.equal(bought.content.body, '# Unlocked');

  const pub = await publishWork({
    privateKey: TEST_PK,
    baseUrl: 'https://base.valueriver.test',
    title: 'CLI Skill Pack',
    summary: 'Published via CLI',
    body: 'Paid content',
    unitPriceUsdc: 1,
    shares: 5,
    fetchImpl: mockFetch
  });
  assert.equal(pub.id, 'new_work_42');
  assert.equal(receivedPublishTitle, 'CLI Skill Pack');
  assert.equal(receivedBearer, 'Bearer api_tok_123');

  const mcpInit = await handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' }, { fetchImpl: mockFetch });
  assert.equal(mcpInit.result.serverInfo.name, 'valueriver-x402');

  const mcpList = await handleJsonRpc(
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_x402_works', arguments: { baseUrl: 'https://base.valueriver.test' } } },
    { fetchImpl: mockFetch }
  );
  assert.match(mcpList.result.content[0].text, /Ramify/);
});
