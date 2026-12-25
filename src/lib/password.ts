/**
 * Password policy for Klui Todo.
 *
 * Requirements:
 * - Minimum 10 characters
 * - At least 1 uppercase letter (A-Z)
 * - At least 1 lowercase letter (a-z)
 * - At least 1 digit (0-9)
 * - At least 1 symbol (non-alphanumeric)
 *
 * `validatePassword` is a pure function returning structured rule checks,
 * suitable for driving a live UI checklist. `assertPassword` throws on
 * failure and is used server-side during signup and password change.
 */

export interface PasswordRuleCheck {
  /** Rule identifier, stable across locales. */
  id: 'minLength' | 'uppercase' | 'lowercase' | 'digit' | 'symbol'
  /** Human-readable description of the rule. */
  label: string
  /** Whether the password satisfies this rule. */
  passed: boolean
}

export interface PasswordValidationResult {
  /** True when every rule passes. */
  valid: boolean
  /** Per-rule breakdown for UI checklists. */
  rules: PasswordRuleCheck[]
}

/** Minimum password length. */
export const MIN_PASSWORD_LENGTH = 10

const UPPERCASE_RE = /[A-Z]/
const LOWERCASE_RE = /[a-z]/
const DIGIT_RE = /[0-9]/
const SYMBOL_RE = /[^A-Za-z0-9]/

/**
 * Validate a password against the full policy.
 *
 * @param password - The candidate password string.
 * @returns Structured result with per-rule pass/fail and overall validity.
 */
export function validatePassword(password: string): PasswordValidationResult {
  const rules: PasswordRuleCheck[] = [
    {
      id: 'minLength',
      label: `At least ${MIN_PASSWORD_LENGTH} characters`,
      passed: password.length >= MIN_PASSWORD_LENGTH,
    },
    {
      id: 'uppercase',
      label: 'At least 1 uppercase letter',
      passed: UPPERCASE_RE.test(password),
    },
    {
      id: 'lowercase',
      label: 'At least 1 lowercase letter',
      passed: LOWERCASE_RE.test(password),
    },
    {
      id: 'digit',
      label: 'At least 1 digit',
      passed: DIGIT_RE.test(password),
    },
    {
      id: 'symbol',
      label: 'At least 1 symbol',
      passed: SYMBOL_RE.test(password),
    },
  ]

  return {
    valid: rules.every((r) => r.passed),
    rules,
  }
}

/**
 * Assert that a password meets the policy. Throws an Error with a clear
 * message listing every failed rule. Use server-side before persisting.
 *
 * @param password - The candidate password string.
 * @throws {Error} When any rule fails.
 */
export function assertPassword(password: string): void {
  const result = validatePassword(password)
  if (result.valid) return
  const failed = result.rules
    .filter((r) => !r.passed)
    .map((r) => r.label)
    .join('; ')
  throw new Error(`Password does not meet requirements: ${failed}`)
}
