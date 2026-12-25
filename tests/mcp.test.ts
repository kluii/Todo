import { describe, expect, it } from 'vitest'
import { createMcpServer } from '~/mcp/server'
import type { ResolvedUser } from '~/types/todo'

/**
 * MCP server tool registration tests.
 *
 * Verifies that all 7 expected V1 tools are registered on the MCP server
 * and that the server can be constructed without errors.
 */

const mockUser: ResolvedUser = {
  id: 'user-1',
  name: 'Test User',
  email: 'test@example.com',
  role: 'user',
  image: null,
}

const EXPECTED_TOOLS = [
  'get_today',
  'list_tasks',
  'create_task',
  'update_task',
  'complete_task',
  'move_task',
  'delete_task',
]

describe('MCP server tool registration', () => {
  it('creates a server without throwing', () => {
    expect(() => createMcpServer(mockUser)).not.toThrow()
  })

  it('registers all 7 expected tools', () => {
    const server = createMcpServer(mockUser)
    const registeredTools = (server as unknown as {
      _registeredTools: Record<string, unknown>
    })._registeredTools

    const toolNames = Object.keys(registeredTools)

    for (const expected of EXPECTED_TOOLS) {
      expect(toolNames).toContain(expected)
    }
  })

  it('registers exactly 7 tools', () => {
    const server = createMcpServer(mockUser)
    const registeredTools = (server as unknown as {
      _registeredTools: Record<string, unknown>
    })._registeredTools

    expect(Object.keys(registeredTools).length).toBe(7)
  })

  it('each tool has a description', () => {
    const server = createMcpServer(mockUser)
    const registeredTools = (server as unknown as {
      _registeredTools: Record<string, { description?: string }>
    })._registeredTools

    for (const [name, tool] of Object.entries(registeredTools)) {
      expect(
        tool.description,
        `Tool ${name} should have a description`,
      ).toBeTruthy()
    }
  })
})
