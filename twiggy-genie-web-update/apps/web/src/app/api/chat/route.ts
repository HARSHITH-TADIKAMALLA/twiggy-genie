import { google } from '@ai-sdk/google';
import { streamText } from 'ai';
import { createTwiggyMcpTools } from '@/lib/mcpTools';
import { buildGenieSystemPrompt } from '@/lib/systemPrompt';

export const maxDuration = 60;

export async function POST(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return new Response(
      JSON.stringify({ error: 'Missing Authorization bearer token' }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const apiBaseUrl = (
    process.env.TWIGGY_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:3001'
  ).replace(/\/+$/, '');
  const modelName = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

  const body = await req.json();
  const { messages, profile } = body;

  let mcp: Awaited<ReturnType<typeof createTwiggyMcpTools>> | null = null;
  try {
    mcp = await createTwiggyMcpTools(`${apiBaseUrl}/mcp`, token);

    const result = streamText({
      model: google(modelName),
      system: buildGenieSystemPrompt(profile),
      messages,
      tools: mcp.tools,
      maxSteps: 8,
      maxRetries: 0,
      onFinish: async () => {
        if (mcp) {
          await mcp.close().catch(() => undefined);
          mcp = null;
        }
      },
    });

    return result.toDataStreamResponse({
      getErrorMessage: (err) =>
        err instanceof Error ? err.message : 'Chat stream failed',
    });
  } catch (err) {
    if (mcp) {
      await mcp.close().catch(() => undefined);
    }
    const message = err instanceof Error ? err.message : 'Chat request failed';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
