import { webcrypto } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { tool, type ToolSet } from 'ai';
import { z } from 'zod';

// Node 18 compatibility
if (!globalThis.crypto) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
}

export async function createTwiggyMcpTools(
  mcpUrl: string,
  bearerToken: string
): Promise<{ tools: ToolSet; close: () => Promise<void> }> {
  const client = new Client({ name: 'twiggy-genie-web', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: {
      headers: { Authorization: `Bearer ${bearerToken}` },
    },
  });

  await client.connect(transport);

  async function callMcp(name: string, args: Record<string, unknown>) {
    const result = await client.callTool({ name, arguments: args });
    const content = Array.isArray(result.content) ? result.content : [];
    const text = content
      .map((c: { type: string; text?: string }) => (c.type === 'text' ? c.text ?? '' : ''))
      .join('\n');
    try {
      const parsed = JSON.parse(text);
      return result.isError ? { isError: true, ...parsed } : parsed;
    } catch {
      return result.isError ? { isError: true, error: text } : { result: text };
    }
  }

  const tools: ToolSet = {
    search_restaurants: tool({
      description:
        'Search open Twiggy restaurants matching city, cuisine, price, rating, spice level, and delivery ETA. Results are filtered to dishes safe for the user diet and allergens.',
      parameters: z.object({
        city: z.string().optional(),
        cuisine: z.string().optional(),
        query: z.string().optional(),
        maxPrice: z.number().int().positive().optional(),
        minRating: z.number().min(0).max(5).optional(),
        maxEtaMinutes: z.number().int().positive().optional(),
        minSpiceLevel: z.number().int().min(0).max(5).optional(),
        maxSpiceLevel: z.number().int().min(0).max(5).optional(),
        includeClosed: z.boolean().optional(),
      }),
      execute: async (args) => callMcp('search_restaurants', args),
    }),

    get_menu: tool({
      description:
        'Fetch dishes for a specific restaurant ID (e.g. R001). Every dish includes isSafe, dietOk, allergenConflicts, and etaMinutes.',
      parameters: z.object({
        restaurantId: z.string(),
        onlySafe: z.boolean().optional(),
        maxPrice: z.number().int().positive().optional(),
        minSpiceLevel: z.number().int().min(0).max(5).optional(),
        maxSpiceLevel: z.number().int().min(0).max(5).optional(),
        query: z.string().optional(),
      }),
      execute: async (args) => callMcp('get_menu', args),
    }),

    add_to_cart: tool({
      description:
        'Add a dish (e.g. D0001) to the user cart. Backend blocks closed restaurants, allergens, diet violations, and mixing restaurants.',
      parameters: z.object({
        dishId: z.string(),
        quantity: z.number().int().positive().max(50).default(1),
      }),
      execute: async (args) => callMcp('add_to_cart', args),
    }),

    view_cart: tool({
      description: 'View the current cart, itemized totals, ETA, and whether extra confirmation (>₹2,000) is required.',
      parameters: z.object({}),
      execute: async () => callMcp('view_cart', {}),
    }),

    preview_order: tool({
      description:
        'Generate a short-lived confirmationId and itemized preview required before place_order. Always show the preview to the user and ask for confirmation first.',
      parameters: z.object({}),
      execute: async () => callMcp('preview_order', {}),
    }),

    place_order: tool({
      description:
        'Place the order using a valid confirmationId from preview_order. Only call after the user explicitly says yes. Orders above ₹2,000 require confirmHighValue: true after a second explicit confirmation.',
      parameters: z.object({
        confirmationId: z.string(),
        confirmHighValue: z.boolean().optional(),
        deliveryAddress: z.string().optional(),
      }),
      execute: async (args) => callMcp('place_order', args),
    }),

    track_order: tool({
      description: 'Track status, ETA, and items for an order belonging to this user.',
      parameters: z.object({
        orderId: z.string(),
      }),
      execute: async (args) => callMcp('track_order', args),
    }),

    cancel_order: tool({
      description: 'Cancel an order belonging to this user (allowed only while PLACED or ACCEPTED).',
      parameters: z.object({
        orderId: z.string(),
      }),
      execute: async (args) => callMcp('cancel_order', args),
    }),
  };

  return {
    tools,
    close: async () => {
      await transport.close();
      await client.close();
    },
  };
}
