import { webcrypto } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Router, type Request, type Response } from 'express';
import { createRequireAuth } from '../middleware/auth.js';
import type { UserRepository } from '../repositories/userRepo.js';
import type { CommerceService } from '../services/commerce.js';
import { createTwiggyMcpServer } from './server.js';

// Node 18 compatibility: globalThis.crypto is built-in from Node 19+
if (!globalThis.crypto) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
}

export function createMcpRouter(
  commerceService: CommerceService,
  userRepo: UserRepository,
  jwtSecret: string
) {
  const router = Router();
  const requireAuth = createRequireAuth(userRepo, jwtSecret);

  // Stateless Streamable HTTP MCP endpoint:
  // Creates a fresh McpServer scoped to req.user! on every authenticated POST /mcp request.
  router.post('/mcp', requireAuth, async (req: Request, res: Response) => {
    const server = createTwiggyMcpServer(req.user!, commerceService);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('MCP request error:', err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error' },
          id: null,
        });
      }
    }
  });

  router.get('/mcp', requireAuth, (_req: Request, res: Response) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed in stateless MCP mode.' },
      id: null,
    });
  });

  router.delete('/mcp', requireAuth, (_req: Request, res: Response) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed in stateless MCP mode.' },
      id: null,
    });
  });

  return router;
}
