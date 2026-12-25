import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { z } from 'zod'
import { resolveRequestUser } from '~/lib/auth-helpers'
import { ServiceError } from '~/services/errors'
import * as tasksService from '~/services/tasks.service'
import { todayString, isValidDateString } from '~/services/recurrence'
import { isValidRank } from '~/services/lexorank'
import type { ResolvedUser, RecurrenceRule } from '~/types/todo'

/**
 * Native MCP server for Klui Todo.
 *
 * Exposes task management tools over Streamable HTTP at `/api/mcp`.
 * Every request is authenticated via `resolveRequestUser` — API keys
 * (`Authorization: Bearer <key>`) resolve to the owning user.
 *
 * Tools call `src/services/tasks.service.ts` directly so ownership checks
 * and SSE broadcasts work identically to the REST API.
 */

/** Server metadata reported to MCP clients during initialization. */
const SERVER_INFO = {
  name: 'klui-todo',
  version: '1.0.0',
} as const

/**
 * Wrap an MCP tool callback so errors surface cleanly to the client.
 * `ServiceError` messages are returned as tool error results; unexpected
 * internal/DB errors are logged server-side and answered with a generic
 * message — raw SQL/DB errors must never reach the MCP client.
 */
function safeToolHandler<Args>(
  fn: (args: Args) => Promise<{
    content: { type: 'text'; text: string }[]
    isError?: boolean
  }>,
): (args: Args) => Promise<{
  content: { type: 'text'; text: string }[]
  isError?: boolean
}> {
  return async (args: Args) => {
    try {
      return await fn(args)
    } catch (err) {
      if (err instanceof ServiceError) {
        return {
          content: [{ type: 'text' as const, text: err.message }],
          isError: true,
        }
      }
      console.error('[mcp] Unexpected tool error:', err)
      return {
        content: [{ type: 'text' as const, text: 'Internal server error' }],
        isError: true,
      }
    }
  }
}

const dateSchema = z
  .string()
  .refine(isValidDateString, { message: 'Expected YYYY-MM-DD format' })

const recurrenceSchema = z.enum(['daily', 'weekdays', 'weekly', 'monthly'])

/**
 * Build a new MCP server instance with all tools registered.
 * Each HTTP request gets a fresh stateless server + transport pair.
 *
 * @param user - The authenticated user making the request.
 * @returns A configured McpServer ready to connect to a transport.
 */
export function createMcpServer(user: ResolvedUser): McpServer {
  const server = new McpServer(SERVER_INFO)
  const userId = user.id

  // -------------------------------------------------------------------------
  // 1. get_today
  // -------------------------------------------------------------------------

  server.registerTool(
    'get_today',
    {
      description:
        "Get today's date and all tasks scheduled for that day. Optionally override the date.",
      inputSchema: {
        date: dateSchema
          .optional()
          .describe('Optional date override (YYYY-MM-DD). Defaults to today.'),
      },
    },
    safeToolHandler(async ({ date }) => {
      const targetDate = date ?? todayString()
      const tasks = await tasksService.listTasksByRange(
        userId,
        targetDate,
        targetDate,
      )
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ date: targetDate, tasks }, null, 2),
          },
        ],
      }
    }),
  )

  // -------------------------------------------------------------------------
  // 2. list_tasks
  // -------------------------------------------------------------------------

  server.registerTool(
    'list_tasks',
    {
      description: 'List tasks within a date range, optionally filtered by completion status.',
      inputSchema: {
        from: dateSchema.describe('Start date (YYYY-MM-DD, inclusive)'),
        to: dateSchema.describe('End date (YYYY-MM-DD, inclusive)'),
        completed: z
          .boolean()
          .optional()
          .describe('Filter by completion status (true = completed only, false = active only)'),
      },
    },
    safeToolHandler(async ({ from, to, completed }) => {
      const tasks = await tasksService.listTasksByRange(userId, from, to, completed)
      return {
        content: [{ type: 'text', text: JSON.stringify({ tasks }, null, 2) }],
      }
    }),
  )

  // -------------------------------------------------------------------------
  // 3. create_task
  // -------------------------------------------------------------------------

  server.registerTool(
    'create_task',
    {
      description: 'Create a new task scheduled for a specific date.',
      inputSchema: {
        title: z.string().min(1).describe('Task title'),
        scheduled_date: dateSchema.describe('Scheduled date (YYYY-MM-DD)'),
        notes: z.string().optional().describe('Optional markdown notes'),
        recurrence_rule: recurrenceSchema
          .optional()
          .describe('Optional recurrence rule for repeating tasks'),
      },
    },
    safeToolHandler(async ({ title, scheduled_date, notes, recurrence_rule }) => {
      const task = await tasksService.createTask(userId, {
        title,
        scheduledDate: scheduled_date,
        notes,
        recurrenceRule: recurrence_rule as RecurrenceRule | undefined,
        createdViaMcp: true,
      })
      return {
        content: [{ type: 'text', text: JSON.stringify({ task }, null, 2) }],
      }
    }),
  )

  // -------------------------------------------------------------------------
  // 4. update_task
  // -------------------------------------------------------------------------

  server.registerTool(
    'update_task',
    {
      description: 'Update a task title, notes, or recurrence rule.',
      inputSchema: {
        task_id: z.string().uuid().describe('The task ID'),
        title: z.string().min(1).optional().describe('New title'),
        notes: z.string().optional().describe('New markdown notes'),
        recurrence_rule: recurrenceSchema
          .nullable()
          .optional()
          .describe('New recurrence rule (null removes recurrence)'),
      },
    },
    safeToolHandler(async ({ task_id, title, notes, recurrence_rule }) => {
      const task = await tasksService.updateTask(task_id, userId, {
        title,
        notes,
        recurrenceRule: recurrence_rule as RecurrenceRule | null | undefined,
      })
      return {
        content: [{ type: 'text', text: JSON.stringify({ task }, null, 2) }],
      }
    }),
  )

  // -------------------------------------------------------------------------
  // 5. complete_task
  // -------------------------------------------------------------------------

  server.registerTool(
    'complete_task',
    {
      description:
        'Mark a task as completed or uncompleted. Completing a recurring task spawns the next occurrence automatically.',
      inputSchema: {
        task_id: z.string().uuid().describe('The task ID'),
        completed: z.boolean().describe('true to complete, false to reopen'),
      },
    },
    safeToolHandler(async ({ task_id, completed }) => {
      const task = await tasksService.completeTask(task_id, userId, completed)
      return {
        content: [{ type: 'text', text: JSON.stringify({ task }, null, 2) }],
      }
    }),
  )

  // -------------------------------------------------------------------------
  // 6. move_task
  // -------------------------------------------------------------------------

  server.registerTool(
    'move_task',
    {
      description: 'Move a task to a different date and/or position.',
      inputSchema: {
        task_id: z.string().uuid().describe('The task ID'),
        scheduled_date: dateSchema.describe('New scheduled date (YYYY-MM-DD)'),
        position: z
          .string()
          .refine(isValidRank, { message: 'Invalid lexical rank format' })
          .optional()
          .describe('Optional explicit position rank'),
      },
    },
    safeToolHandler(async ({ task_id, scheduled_date, position }) => {
      const task = await tasksService.moveTask(task_id, userId, {
        scheduledDate: scheduled_date,
        position,
      })
      return {
        content: [{ type: 'text', text: JSON.stringify({ task }, null, 2) }],
      }
    }),
  )

  // -------------------------------------------------------------------------
  // 7. delete_task
  // -------------------------------------------------------------------------

  server.registerTool(
    'delete_task',
    {
      description: 'Permanently delete a task.',
      inputSchema: {
        task_id: z.string().uuid().describe('The task ID'),
      },
    },
    safeToolHandler(async ({ task_id }) => {
      await tasksService.deleteTask(task_id, userId)
      return {
        content: [{ type: 'text', text: JSON.stringify({ ok: true }) }],
      }
    }),
  )

  return server
}

/**
 * Close the MCP server once the response body has been fully consumed.
 *
 * The streamable transport replies with a `text/event-stream` body that is
 * still being produced when `handleRequest` resolves. Closing the server in a
 * `finally` block would terminate that stream before the client reads it, so
 * the close is deferred until the body ends or the client disconnects.
 */
function closeAfterResponse(
  response: Response,
  close: () => void,
): Response {
  if (!response.body) {
    close()
    return response
  }

  const reader = response.body.getReader()
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (done) {
          controller.close()
          close()
          return
        }
        controller.enqueue(value)
      } catch (err) {
        controller.error(err)
        close()
      }
    },
    cancel(reason) {
      void reader.cancel(reason).finally(close)
    },
  })

  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  })
}

/**
 * Handle an incoming MCP HTTP request.
 *
 * Authenticates via `resolveRequestUser`, creates a stateless MCP server
 * and transport, and delegates to the transport's `handleRequest`.
 *
 * @param request - The incoming Fetch API request.
 * @returns The HTTP response from the MCP transport, or 401 if unauthenticated.
 */
export async function handleMcpRequest(request: Request): Promise<Response> {
  const user = await resolveRequestUser(request)
  if (!user) {
    return Response.json(
      { error: 'Authentication required. Provide a valid API key via Authorization: Bearer <key>.' },
      { status: 401 },
    )
  }

  const server = createMcpServer(user)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless mode
  })

  try {
    await server.connect(transport)
    const response = await transport.handleRequest(request)
    return closeAfterResponse(response, () => {
      void server.close().catch(() => {})
    })
  } catch (err) {
    void server.close().catch(() => {})
    if (err instanceof ServiceError) {
      return Response.json(
        { error: err.message },
        { status: err.status },
      )
    }
    // Log the real error server-side; never leak raw DB/SQL messages.
    console.error('[mcp] Unexpected error:', err)
    return Response.json({ error: 'Internal server error' }, { status: 500 })
  }
}
