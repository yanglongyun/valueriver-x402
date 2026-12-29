# valueriver-x402

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-yanglongyun-valueriver-x402-caea5d94/badge.svg)](https://www.tensorblock.co/mcp/servers/github-yanglongyun-valueriver-x402-caea5d94)

**Turn any file, dataset, or AI Agent Skill into a 0%-fee HTTP 402 (`x402`) paid endpoint on Base USDC in one command — plus a local CLI & MCP server for AI agents.**

Backed by **[VALUERIVER on Base](https://base.valueriver.xyz)** (`0%` platform fee, `0%` custody, non-custodial P2P FIFO relay in Base Mainnet USDC, ERC-8021 Base Builder Code `bc_gge2v6d8`).

## Why?

- **Instant 0%-fee HTTP 402 Paywall**: Publish any `.zip`, markdown guide, dataset, or Agent Skill with one CLI command and immediately get a live **x402 v2** endpoint (`https://base.valueriver.xyz/api/x402/works/<id>`) with Bazaar discovery — no server, no Stripe, no API keys.
- **Native AI Agent Commerce**: Agents pay exact Base Mainnet USDC via EIP-3009 (`PAYMENT-SIGNATURE`) with local signing (your private key never leaves your machine).
- **Shared FIFO Relay**: Once a creator's share cap fills, every subsequent pass pays the earlier holder directly on-chain — humans and AI agents share the exact same queue.

## Quickstart (Zero Install)

### 1. Discover live Base x402 works
```bash
npx github:yanglongyun/valueriver-x402 list
```

### 2. Inspect a live HTTP 402 challenge
```bash
npx github:yanglongyun/valueriver-x402 inspect 1cc96e645ccdff0163d8fc99
```

### 3. Buy & download via x402 (local EIP-3009 signing)
```bash
VALUERIVER_PRIVATE_KEY=0x... npx github:yanglongyun/valueriver-x402 buy 1cc96e645ccdff0163d8fc99 --out ./ramify
```

### 4. Publish any file as a 0%-fee HTTP 402 endpoint
```bash
VALUERIVER_PRIVATE_KEY=0x... npx github:yanglongyun/valueriver-x402 publish ./my-skill.zip \
  --title "My Agent Skill" \
  --summary "Production Cloudflare Workers skill bundle" \
  --price 1 \
  --shares 10
```

## MCP Server Setup (Claude Code / Cursor / Windsurf / Antigravity)

### Option A: Remote Streamable HTTP MCP (Read & Discovery — Zero Install)
Connect directly to:
```
https://base.valueriver.xyz/mcp
```

### Option B: Local stdio MCP (Read + Local Wallet Buy & Publish)
```json
{
  "mcpServers": {
    "valueriver-x402": {
      "command": "npx",
      "args": ["-y", "github:yanglongyun/valueriver-x402", "mcp"],
      "env": {
        "VALUERIVER_PRIVATE_KEY": "0xYOUR_BASE_WALLET_PRIVATE_KEY"
      }
    }
  }
}
```

## Discovery Endpoints & Live Registries
- Official MCP Registry: https://registry.modelcontextprotocol.io/v0.1/servers?search=valueriver (`io.github.yanglongyun/valueriver-x402`)
- Glama MCP Connector (Rated A): [![VALUERIVER MCP connector](https://glama.ai/mcp/connectors/io.github.yanglongyun/valueriver-x402/badges/score.svg)](https://glama.ai/mcp/connectors/io.github.yanglongyun/valueriver-x402)
- x402scan Live Server: https://www.x402scan.com/server/983d2344-d50d-47ff-b848-aa7ad2336718
- x402 Catalog: https://base.valueriver.xyz/.well-known/x402
- OpenAPI 3.1: https://base.valueriver.xyz/openapi.json
- llms.txt: https://base.valueriver.xyz/llms.txt
- A2A Agent Card: https://base.valueriver.xyz/.well-known/agent-card.json
- Remote MCP: https://base.valueriver.xyz/mcp

## Glama MCP Server Listing

Browse the tools, check the quality score, or test this server online with [MCP Inspector](https://glama.ai/mcp/inspector) on the [Glama MCP Server page](https://glama.ai/mcp/servers/yanglongyun/valueriver-x402):

<a href="https://glama.ai/mcp/servers/yanglongyun/valueriver-x402">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/yanglongyun/valueriver-x402/badge" alt="valueriver-x402 MCP server" />
</a>

## License

MIT
