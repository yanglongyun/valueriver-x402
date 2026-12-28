#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { DEFAULT_BASE_URL, buyWork, inspectWork, listWorks, publishWork } from '../src/client.js';
import { startStdioMcpServer } from '../src/mcp.js';

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function usage() {
  console.log(`valueriver-x402 — CLI & MCP server for 0%-fee HTTP 402 (x402) digital works on Base USDC

Usage:
  valueriver-x402 list [--url <baseUrl>]
  valueriver-x402 inspect <workId> [--url <baseUrl>]
  valueriver-x402 buy <workId> [--out <dir>] [--key <0x...>] [--url <baseUrl>]
  valueriver-x402 publish [file1 file2 ...] --title "<title>" --summary "<summary>" [--body "<text>" | --body-file <path>] [--preview "<text>"] [--price <usdc>] [--shares <n>] [--key <0x...>] [--url <baseUrl>]
  valueriver-x402 mcp

Environment:
  VALUERIVER_PRIVATE_KEY   Base EOA private key (used locally for EIP-191 login & EIP-3009 x402 signing)
  VALUERIVER_BASE_URL      Override API base URL (default: ${DEFAULT_BASE_URL})`);
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];
  const baseUrl = flags.url || process.env.VALUERIVER_BASE_URL || DEFAULT_BASE_URL;
  const privateKey = flags.key || process.env.VALUERIVER_PRIVATE_KEY;

  if (!cmd || cmd === 'help' || flags.help) {
    usage();
    return;
  }

  if (cmd === 'mcp') {
    startStdioMcpServer();
    return;
  }

  if (cmd === 'list') {
    const catalog = await listWorks({ baseUrl });
    if (flags.json) {
      console.log(JSON.stringify(catalog, null, 2));
      return;
    }
    console.log(`VALUERIVER Base x402 Catalog (${catalog.works?.length || 0} works · Builder Code: ${catalog.builderCode})\n`);
    for (const w of catalog.works || []) {
      console.log(`• ${w.id}  ${w.title}  (${w.priceUsdc} USDC · ${w.transferCount}/${w.totalShares} · ${w.phase})`);
      console.log(`  x402: ${w.x402Url}`);
    }
    return;
  }

  if (cmd === 'inspect') {
    const workId = positional[1];
    const res = await inspectWork(workId, { baseUrl });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === 'buy') {
    const workId = positional[1];
    const res = await buyWork(workId, { privateKey, baseUrl, outDir: flags.out });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === 'publish') {
    const filePaths = positional.slice(1);
    const bodyText = flags['body-file'] ? await readFile(flags['body-file'], 'utf8') : flags.body || '';
    const res = await publishWork({
      privateKey,
      baseUrl,
      title: flags.title,
      summary: flags.summary,
      preview: flags.preview || '',
      body: bodyText,
      filePaths,
      unitPriceUsdc: flags.price ? Number(flags.price) : 1,
      shares: flags.shares ? Number(flags.shares) : 10
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  usage();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(`Error: ${err?.message || err}`);
  process.exitCode = 1;
});
