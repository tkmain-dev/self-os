import { Router, type Request, type Response } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { registerWikiTools } from '../mcp/wikiTools';
import { registerScheduleTools } from '../mcp/scheduleTools';
import { registerWishTools } from '../mcp/wishTools';

// FR#61: claude.ai (Cowork / モバイル / Web) カスタムコネクタ用 MCP サーバー。
// /mcp/<MCP_SECRET> のシークレットパスで保護（server/app.ts でマウント）。
// ツール本体は server/mcp/ 配下（Wiki / スケジュール / ウィッシュリスト）。

const router = Router();

function buildServer(): McpServer {
  const server = new McpServer({ name: 'techo-wiki', version: '1.1.0' });
  registerWikiTools(server);
  registerScheduleTools(server);
  registerWishTools(server);
  return server;
}

// Stateless Streamable HTTP: リクエストごとに server + transport を生成
router.post('/', async (req: Request, res: Response) => {
  try {
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      transport.close();
      server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error('MCP error:', e);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal server error' },
        id: null,
      });
    }
  }
});

// Stateless のため GET(SSE)/DELETE(セッション終了) は未対応
router.get('/', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed' },
    id: null,
  });
});
router.delete('/', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed' },
    id: null,
  });
});

export default router;
