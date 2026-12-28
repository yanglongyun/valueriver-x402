import readline from 'node:readline';
import { DEFAULT_BASE_URL, buyWork, inspectWork, listWorks, publishWork } from './client.js';

const PROTOCOL_VERSION = '2025-03-26';

export const TOOLS = [
  {
    name: 'list_x402_works',
    description: 'List live digital works payable via Base Mainnet USDC x402 (HTTP 402) on VALUERIVER.',
    inputSchema: {
      type: 'object',
      properties: {
        baseUrl: { type: 'string', description: 'Optional VALUERIVER Base URL (defaults to https://base.valueriver.xyz).' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'inspect_x402_work',
    description: 'Inspect the live HTTP 402 payment requirement, price, and FIFO relay slot for a VALUERIVER work.',
    inputSchema: {
      type: 'object',
      properties: {
        workId: { type: 'string', description: 'Work ID from list_x402_works.' },
        baseUrl: { type: 'string' }
      },
      required: ['workId'],
      additionalProperties: false
    }
  },
  {
    name: 'buy_x402_work',
    description:
      'Pay exact Base USDC via x402 EIP-3009 using local VALUERIVER_PRIVATE_KEY to unlock a work and enter its FIFO recovery queue.',
    inputSchema: {
      type: 'object',
      properties: {
        workId: { type: 'string', description: 'Work ID to purchase.' },
        outDir: { type: 'string', description: 'Optional local directory to write CONTENT.md and attachments.' },
        baseUrl: { type: 'string' }
      },
      required: ['workId'],
      additionalProperties: false
    }
  },
  {
    name: 'publish_x402_work',
    description:
      'Publish a markdown deliverable or local files to VALUERIVER on Base USDC as an instant 0%-fee HTTP 402 endpoint using VALUERIVER_PRIVATE_KEY.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        summary: { type: 'string' },
        preview: { type: 'string' },
        body: { type: 'string' },
        filePaths: { type: 'array', items: { type: 'string' } },
        unitPriceUsdc: { type: 'number', minimum: 1 },
        shares: { type: 'integer', minimum: 1 },
        baseUrl: { type: 'string' }
      },
      required: ['title', 'summary'],
      additionalProperties: false
    }
  }
];

export async function handleJsonRpc(msg, { env = process.env, fetchImpl = fetch } = {}) {
  const id = msg?.id ?? null;
  const method = msg?.method;
  const params = msg?.params || {};

  if (method === 'notifications/initialized') return null;
  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'valueriver-x402', version: '0.1.0' }
      }
    };
  }
  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }
  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments || {};
    const baseUrl = args.baseUrl || env.VALUERIVER_BASE_URL || DEFAULT_BASE_URL;
    try {
      let data;
      if (name === 'list_x402_works') {
        data = await listWorks({ baseUrl, fetchImpl });
      } else if (name === 'inspect_x402_work') {
        data = await inspectWork(args.workId, { baseUrl, fetchImpl });
      } else if (name === 'buy_x402_work') {
        data = await buyWork(args.workId, {
          privateKey: env.VALUERIVER_PRIVATE_KEY,
          baseUrl,
          outDir: args.outDir,
          fetchImpl
        });
      } else if (name === 'publish_x402_work') {
        data = await publishWork({
          privateKey: env.VALUERIVER_PRIVATE_KEY,
          baseUrl,
          title: args.title,
          summary: args.summary,
          preview: args.preview,
          body: args.body,
          filePaths: args.filePaths || [],
          unitPriceUsdc: args.unitPriceUsdc ?? 1,
          shares: args.shares ?? 10,
          fetchImpl
        });
      } else {
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } };
      }
      return {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] }
      };
    } catch (error) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: String(error?.message || error) }]
        }
      };
    }
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
}

export function startStdioMcpServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const msg = JSON.parse(trimmed);
      const reply = await handleJsonRpc(msg);
      if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
    } catch (err) {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: String(err?.message || err) } })}\n`
      );
    }
  });
}
