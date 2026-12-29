# Security Policy

## Local Key Custody

`valueriver-x402` signs EIP-3009 USDC authorizations (`TransferWithAuthorization`) and EIP-191 sign-in challenges strictly on the local machine using `viem`. Private keys (`VALUERIVER_PRIVATE_KEY`) are never transmitted over the network or logged to stdout/stderr.

## Reporting a Vulnerability

Please report security issues privately to `riveraeg66@gmail.com` with steps to reproduce. We aim to acknowledge reports within 48 hours.
