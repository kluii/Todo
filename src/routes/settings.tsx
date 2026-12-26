/**
 * Settings page — profile, avatar, change password, and API keys.
 *
 * Profile: preview current avatar (generated minidenticon or custom),
 * upload a custom PNG/JPEG/WebP (<= 512 KB), reset to the generated
 * avatar, and edit the display name. When Klui Auth SSO is enabled,
 * profile fields are read-only with a link to manage them at the
 * identity provider.
 *
 * Password: change password form with live strength checklist. Hidden
 * when Klui Auth SSO is enabled (no local password).
 *
 * API Keys: list keys, create named `klui_...` key (shown once with copy
 * button), revoke key, and show a ready-to-copy MCP JSON config snippet.
 * Always fully functional regardless of SSO state.
 */

import { useState, useEffect, useRef } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import {
  Copy,
  Check,
  Plus,
  Trash2,
  Key,
  Upload,
  Camera,
  ExternalLink,
  Bot,
  Pencil,
  Send,
} from 'lucide-react'
import { Navbar } from '~/components/Navbar'
import { Avatar } from '~/components/Avatar'
import { ConfirmDialog, Modal } from '~/components/Modal'
import { useToast } from '~/components/Toast'
import { maskWebhookUrl } from '~/components/DelegationBadge'
import { authClient } from '~/lib/auth-client'
import {
  getMe,
  updateMe,
  uploadAvatar,
  removeAvatar,
  listApiKeys,
  createApiKey,
  revokeApiKey,
  getConfig,
} from '~/lib/api-client'
import {
  useDelegateAgents,
  useDelegateProviders,
  useCreateDelegateAgent,
  useUpdateDelegateAgent,
  useDeleteDelegateAgent,
  useTestDelegateAgent,
} from '~/hooks/use-delegate'
import { validatePassword } from '~/lib/password'
import type { DelegateAgentDTO } from '~/types/todo'

export const Route = createFileRoute('/settings')({
  component: SettingsPage,
})

/** Resize an image file to a 256x256 square cover crop via canvas. */
function resizeImageToDataUrl(file: File, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Canvas not supported'))
        return
      }
      const scale = Math.max(size / img.width, size / img.height)
      const w = img.width * scale
      const h = img.height * scale
      const x = (size - w) / 2
      const y = (size - h) / 2
      ctx.drawImage(img, x, y, w, h)
      let dataUrl = canvas.toDataURL('image/webp', 0.85)
      if (!dataUrl.startsWith('data:image/webp')) {
        dataUrl = canvas.toDataURL('image/png')
      }
      resolve(dataUrl)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Failed to load image'))
    }
    img.src = url
  })
}

function SettingsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const { data: session, isPending: sessionPending } =
    authClient.useSession()

  const { data: config } = useQuery({
    queryKey: ['config'],
    queryFn: getConfig,
    staleTime: 10_000,
  })

  const kluiAuthEnabled = config?.kluiAuthEnabled ?? false
  const kluiAuthIssuer = config?.kluiAuthIssuer ?? null

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: getMe,
    enabled: !!session,
    retry: false,
  })

  const { data: apiKeys } = useQuery({
    queryKey: ['api-keys'],
    queryFn: listApiKeys,
    enabled: !!session,
  })

  // Profile form state.
  const [displayName, setDisplayName] = useState('')
  const [profileSaved, setProfileSaved] = useState(false)
  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false)

  // Change password state.
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [changePasswordError, setChangePasswordError] = useState<string | null>(null)
  const [changePasswordLoading, setChangePasswordLoading] = useState(false)

  // API key creation state.
  const [newKeyName, setNewKeyName] = useState('')
  const [createdKey, setCreatedKey] = useState<{
    name: string
    keyValue: string
  } | null>(null)
  const [copied, setCopied] = useState(false)
  const [revokeKeyId, setRevokeKeyId] = useState<string | null>(null)

  // Sync form on first load of each user only — a background `me`
  // refetch must not overwrite an in-progress edit.
  const hydratedForRef = useRef<string | null>(null)
  useEffect(() => {
    if (me && hydratedForRef.current !== me.id) {
      hydratedForRef.current = me.id
      setDisplayName(me.name)
    }
  }, [me])

  // Redirect to login when unauthenticated.
  useEffect(() => {
    if (!sessionPending && !session) {
      navigate({ to: '/login' })
    }
  }, [sessionPending, session, navigate])

  const updateMeMutation = useMutation({
    mutationFn: updateMe,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['me'] })
      toast('Settings saved', 'success')
      setProfileSaved(true)
      setTimeout(() => setProfileSaved(false), 2000)
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to save profile', 'error')
    },
  })

  const uploadAvatarMutation = useMutation({
    mutationFn: uploadAvatar,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['me'] })
      toast('Avatar updated', 'success')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to upload avatar', 'error')
    },
  })

  const removeAvatarMutation = useMutation({
    mutationFn: removeAvatar,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['me'] })
      toast('Avatar removed', 'destructive')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to remove avatar', 'error')
    },
  })

  const createKeyMutation = useMutation({
    mutationFn: createApiKey,
    onSuccess: (key) => {
      queryClient.invalidateQueries({ queryKey: ['api-keys'] })
      toast('API key created', 'success')
      setCreatedKey({ name: newKeyName, keyValue: key.secret })
      setNewKeyName('')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to create API key', 'error')
    },
  })

  const revokeKeyMutation = useMutation({
    mutationFn: revokeApiKey,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['api-keys'] })
      toast('API key revoked', 'destructive')
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Failed to revoke API key', 'error')
    },
  })

  // -------------------------------------------------------------------------
  // Delegate agents
  // -------------------------------------------------------------------------

  const { data: delegateAgents } = useDelegateAgents(!!session)
  const { data: delegateProviders } = useDelegateProviders(!!session)
  const createAgentMutation = useCreateDelegateAgent()
  const updateAgentMutation = useUpdateDelegateAgent()
  const deleteAgentMutation = useDeleteDelegateAgent()
  const testAgentMutation = useTestDelegateAgent()

  // Agent add/edit form state.
  const [agentFormOpen, setAgentFormOpen] = useState(false)
  const [editingAgent, setEditingAgent] = useState<DelegateAgentDTO | null>(null)
  const [formProvider, setFormProvider] = useState('openbot')
  const [formName, setFormName] = useState('')
  const [formWebhookUrl, setFormWebhookUrl] = useState('')
  const [formSigningSecret, setFormSigningSecret] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [deleteAgentTarget, setDeleteAgentTarget] =
    useState<DelegateAgentDTO | null>(null)
  // Per-agent test result: agentId -> { ok, latencyMs?, error? }
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; latencyMs?: number; error?: string }>
  >({})

  const openAddAgentForm = () => {
    setEditingAgent(null)
    setFormProvider(delegateProviders?.[0]?.id ?? 'openbot')
    setFormName('')
    setFormWebhookUrl('')
    setFormSigningSecret('')
    setFormError(null)
    setAgentFormOpen(true)
  }

  const openEditAgentForm = (agent: DelegateAgentDTO) => {
    setEditingAgent(agent)
    setFormProvider(agent.provider)
    setFormName(agent.name)
    setFormWebhookUrl(agent.webhookUrl)
    setFormSigningSecret('')
    setFormError(null)
    setAgentFormOpen(true)
  }

  const handleSaveAgent = () => {
    setFormError(null)
    const name = formName.trim()
    const webhookUrl = formWebhookUrl.trim()
    const signingSecret = formSigningSecret

    if (!name) {
      setFormError('Agent name is required')
      return
    }
    if (!webhookUrl) {
      setFormError('Webhook URL is required')
      return
    }
    try {
      new URL(webhookUrl)
    } catch {
      setFormError('Webhook URL must be a valid URL')
      return
    }
    if (!editingAgent && signingSecret.length < 8) {
      setFormError('Signing secret must be at least 8 characters')
      return
    }
    if (editingAgent && signingSecret && signingSecret.length < 8) {
      setFormError('Signing secret must be at least 8 characters')
      return
    }

    if (editingAgent) {
      updateAgentMutation.mutate(
        {
          agentId: editingAgent.id,
          input: {
            name,
            webhookUrl,
            ...(signingSecret ? { signingSecret } : {}),
          },
        },
        {
          onSuccess: () => {
            toast('Agent updated', 'success')
            setAgentFormOpen(false)
          },
          onError: (err) =>
            setFormError(
              err instanceof Error ? err.message : 'Failed to update agent',
            ),
        },
      )
    } else {
      createAgentMutation.mutate(
        {
          provider: formProvider,
          name,
          webhookUrl,
          signingSecret,
        },
        {
          onSuccess: () => {
            toast('Agent added', 'success')
            setAgentFormOpen(false)
          },
          onError: (err) =>
            setFormError(
              err instanceof Error ? err.message : 'Failed to create agent',
            ),
        },
      )
    }
  }

  const handleTestAgent = (agentId: string) => {
    testAgentMutation.mutate(agentId, {
      onSuccess: (result) => {
        setTestResults((prev) => ({
          ...prev,
          [agentId]: {
            ok: result.ok,
            latencyMs: result.latencyMs,
            error: result.error,
          },
        }))
      },
      onError: (err) => {
        setTestResults((prev) => ({
          ...prev,
          [agentId]: {
            ok: false,
            error: err instanceof Error ? err.message : 'Test failed',
          },
        }))
      },
    })
  }

  if (!sessionPending && !session) return null

  const handleSaveProfile = () => {
    updateMeMutation.mutate({
      name: displayName.trim(),
    })
  }

  const handleAvatarFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    try {
      const dataUrl = await resizeImageToDataUrl(file, 256)
      uploadAvatarMutation.mutate(dataUrl)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to process image', 'error')
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setChangePasswordError(null)

    const result = validatePassword(newPassword)
    if (!result.valid) {
      setChangePasswordError('New password does not meet all requirements')
      return
    }

    setChangePasswordLoading(true)
    try {
      const res = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      })
      if (res.error) {
        setChangePasswordError(res.error.message ?? 'Failed to change password')
      } else {
        toast('Password changed', 'success')
        setCurrentPassword('')
        setNewPassword('')
      }
    } catch (err) {
      setChangePasswordError(
        err instanceof Error ? err.message : 'Failed to change password',
      )
    } finally {
      setChangePasswordLoading(false)
    }
  }

  const handleCreateKey = () => {
    const name = newKeyName.trim()
    if (name) createKeyMutation.mutate(name)
  }

  const handleCopyKey = async () => {
    if (!createdKey) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(createdKey.keyValue)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = createdKey.keyValue
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      setCopied(true)
      toast('API key copied', 'success')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast('Copy failed — select the key and copy manually', 'error')
    }
  }

  const newPasswordResult = validatePassword(newPassword)

  const mcpConfigSnippet = createdKey
    ? `{
  "mcpServers": {
    "klui-todo": {
      "url": "${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3003'}/api/mcp",
      "headers": {
        "Authorization": "Bearer ${createdKey.keyValue}"
      }
    }
  }
}`
    : ''

  const inputClass =
    'w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3.5 py-2.5 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)] transition-colors'

  const user = me ?? null

  return (
    <div className="min-h-screen bg-[var(--color-bg)]">
      <Navbar user={user} />

      <main className="mx-auto max-w-3xl px-4 sm:px-6 py-8 space-y-10">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-fg)]">
          Settings
        </h1>

        {/* Profile */}
        <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <h2 className="mb-5 text-lg font-semibold text-[var(--color-fg)]">
            {kluiAuthEnabled ? 'Profil' : 'Profile'}
          </h2>

          {kluiAuthEnabled ? (
            /* SSO mode: read-only profile with link to Klui Auth */
            <div className="flex items-start gap-6 flex-wrap">
              <div className="flex flex-col items-center gap-3">
                <Avatar
                  userId={me?.id ?? ''}
                  name={me?.name ?? 'User'}
                  email={me?.email}
                  image={me?.image}
                  size={80}
                />
              </div>

              <div className="flex-1 min-w-[250px] space-y-4">
                <div>
                  <p className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]">
                    Nom
                  </p>
                  <p className="text-sm text-[var(--color-fg-muted)]">{me?.name}</p>
                </div>

                <div>
                  <p className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]">
                    Email
                  </p>
                  <p className="text-sm text-[var(--color-fg-muted)]">{me?.email}</p>
                </div>

                {me?.role === 'admin' && (
                  <span className="inline-flex items-center rounded-full border border-[var(--color-border-strong)] px-2 py-0.5 text-xs font-medium text-[var(--color-fg-muted)]">
                    Server Admin
                  </span>
                )}

                {kluiAuthIssuer && (
                  <a
                    href={`${kluiAuthIssuer}/account`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
                  >
                    <ExternalLink size={15} />
                    Gérer mon profil sur Klui
                  </a>
                )}
              </div>
            </div>
          ) : (
            /* Standalone mode: editable profile */
            <div className="flex items-start gap-6 flex-wrap">
              {/* Avatar preview + upload */}
              <div className="flex flex-col items-center gap-3">
                <div className="relative group">
                  <Avatar
                    userId={me?.id ?? ''}
                    name={displayName || 'User'}
                    email={me?.email}
                    image={me?.image}
                    size={80}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadAvatarMutation.isPending}
                    className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    aria-label="Upload photo"
                  >
                    <Camera size={24} className="text-white" />
                  </button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarFileChange}
                  className="hidden"
                />
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadAvatarMutation.isPending}
                    className="flex items-center gap-1.5 rounded-lg border border-[var(--color-border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] disabled:opacity-50 transition-colors"
                  >
                    <Upload size={13} />
                    {uploadAvatarMutation.isPending ? 'Uploading…' : 'Upload photo'}
                  </button>
                  {me?.image && (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveAvatar(true)}
                      disabled={removeAvatarMutation.isPending}
                      className="flex items-center gap-1.5 rounded-lg border border-red-600/50 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-600 hover:text-white hover:border-red-600 dark:text-red-500 dark:border-red-500/50 dark:hover:bg-red-600 dark:hover:text-white transition-colors"
                    >
                      <Trash2 size={13} />
                      Remove photo
                    </button>
                  )}
                </div>
                <span className="text-xs text-[var(--color-muted)]">
                  {me?.image ? 'Custom photo' : 'Generated avatar'}
                </span>
              </div>

              {/* Form fields */}
              <div className="flex-1 min-w-[250px] space-y-4">
                <div>
                  <label
                    htmlFor="display-name"
                    className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
                  >
                    Display Name
                  </label>
                  <input
                    id="display-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    disabled={
                      updateMeMutation.isPending || !displayName.trim()
                    }
                    className="rounded-lg bg-[var(--color-fg)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
                  >
                    {updateMeMutation.isPending ? 'Saving…' : 'Save'}
                  </button>
                  {profileSaved && (
                    <span className="flex items-center gap-1.5 text-sm text-[var(--color-fg-muted)]">
                      <Check size={15} />
                      Saved
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-sm text-[var(--color-fg-muted)]">{me?.email}</p>
                  {me?.role === 'admin' && (
                    <span className="inline-flex items-center rounded-full border border-[var(--color-border-strong)] px-2 py-0.5 text-xs font-medium text-[var(--color-fg-muted)]">
                      Server Admin
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Change Password — hidden when SSO is enabled */}
        {!kluiAuthEnabled && (
          <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
            <h2 className="mb-5 text-lg font-semibold text-[var(--color-fg)]">
              Change password
            </h2>

            <form method="post" onSubmit={handleChangePassword} className="space-y-4">
              {changePasswordError && (
                <div className="rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] px-4 py-3 text-sm text-[var(--color-fg)]">
                  {changePasswordError}
                </div>
              )}

              <div>
                <label
                  htmlFor="current-password"
                  className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
                >
                  Current password
                </label>
                <input
                  id="current-password"
                  name="current-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="new-password"
                  className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
                >
                  New password
                </label>
                <input
                  id="new-password"
                  name="new-password"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputClass}
                />

                {newPassword.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {newPasswordResult.rules.map((rule) => (
                      <li key={rule.id} className="flex items-center gap-2 text-xs">
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded-full border transition-colors ${
                            rule.passed
                              ? 'border-[var(--color-fg)] bg-[var(--color-fg)] text-[var(--color-bg)]'
                              : 'border-[var(--color-border-strong)] text-transparent'
                          }`}
                        >
                          <Check size={10} strokeWidth={3} />
                        </span>
                        <span
                          className={
                            rule.passed
                              ? 'text-[var(--color-fg)]'
                              : 'text-[var(--color-muted)]'
                          }
                        >
                          {rule.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <button
                type="submit"
                disabled={changePasswordLoading || !newPasswordResult.valid || !currentPassword}
                className="rounded-lg bg-[var(--color-fg)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {changePasswordLoading ? 'Changing…' : 'Change password'}
              </button>
            </form>
          </section>
        )}

        {/* API Keys */}
        <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-[var(--color-fg)]">
                API Keys
              </h2>
              <p className="mt-1 text-sm text-[var(--color-muted)]">
                Keys for MCP clients and automation agents.
              </p>
            </div>
            <Key size={20} className="text-[var(--color-muted)]" />
          </div>

          {/* Create new key */}
          <div className="mb-6 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateKey()
                }}
                placeholder="Key name (e.g. Claude Code, OpenBot)"
                className={`flex-1 ${inputClass}`}
              />
              <button
                type="button"
                onClick={handleCreateKey}
                disabled={createKeyMutation.isPending || !newKeyName.trim()}
                className="flex items-center gap-2 rounded-lg bg-[var(--color-fg)] px-4 py-2.5 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                <Plus size={15} />
                Create
              </button>
            </div>
          </div>

          {/* Created key — shown once */}
          {createdKey && (
            <div className="mb-6 rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] p-4">
              <p className="mb-2 text-sm font-medium text-[var(--color-fg)]">
                Key created: {createdKey.name}
              </p>
              <p className="mb-3 text-xs text-[var(--color-muted)]">
                Copy this key now. It will not be shown again.
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 overflow-x-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2.5 font-mono text-xs text-[var(--color-fg)] whitespace-nowrap">
                  {createdKey.keyValue}
                </code>
                <button
                  type="button"
                  onClick={handleCopyKey}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--color-border-strong)] px-3 py-2.5 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>

              {/* MCP config snippet */}
              <div className="mt-4">
                <p className="mb-2 text-sm font-medium text-[var(--color-fg-muted)]">
                  MCP Config
                </p>
                <pre className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4 font-mono text-xs text-[var(--color-fg-muted)]">
                  {mcpConfigSnippet}
                </pre>
              </div>

              <button
                type="button"
                onClick={() => setCreatedKey(null)}
                className="mt-3 text-xs text-[var(--color-muted)] hover:text-[var(--color-fg)] underline underline-offset-2 transition-colors"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Key list */}
          {apiKeys && apiKeys.length > 0 ? (
            <div className="space-y-2">
              {apiKeys.map((key) => (
                <div
                  key={key.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--color-fg)]">
                      {key.name ?? 'Unnamed key'}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[var(--color-muted)]">
                      {key.start ? `${key.start}…` : (key.prefix ?? '')}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                      Created {new Date(key.createdAt).toLocaleDateString()}
                      {key.lastRequest &&
                        ` · Last used ${new Date(key.lastRequest).toLocaleDateString()}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRevokeKeyId(key.id)}
                    className="ml-4 shrink-0 rounded-lg p-2 text-red-600 hover:bg-red-600/10 dark:text-red-500 dark:hover:bg-red-500/10 transition-colors"
                    aria-label={`Revoke ${key.name ?? 'key'}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-[var(--color-muted)]">
              No API keys yet. Create one above to connect an agent.
            </p>
          )}
        </section>

        {/* Delegate */}
        <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <div className="mb-5 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[var(--color-fg)]">
                Delegate
              </h2>
              <p className="mt-1 text-sm text-[var(--color-muted)]">
                Configure AI agents to execute delegated tasks via webhooks.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddAgentForm}
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--color-fg)] px-3 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 transition-opacity"
            >
              <Plus size={15} />
              Add agent
            </button>
          </div>

          {delegateAgents && delegateAgents.length > 0 ? (
            <div className="space-y-2">
              {delegateAgents.map((agent) => {
                const test = testResults[agent.id]
                const providerLabel =
                  delegateProviders?.find((p) => p.id === agent.provider)
                    ?.label ?? agent.provider
                return (
                  <div
                    key={agent.id}
                    className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-3"
                  >
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium text-[var(--color-fg)]">
                            {agent.name}
                          </p>
                          <span className="shrink-0 rounded border border-[var(--color-border-strong)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-fg-muted)] select-none">
                            {providerLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-xs text-[var(--color-muted)]">
                          {maskWebhookUrl(agent.webhookUrl)}
                        </p>
                        {test && (
                          <p
                            className={`mt-1 text-xs ${
                              test.ok
                                ? 'text-[var(--color-fg-muted)]'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {test.ok
                              ? `Connected (${test.latencyMs} ms)`
                              : (test.error ?? 'Connection failed')}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleTestAgent(agent.id)}
                          disabled={testAgentMutation.isPending}
                          className="flex items-center gap-1 rounded-lg border border-[var(--color-border-strong)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] disabled:opacity-50 transition-colors"
                        >
                          <Send size={12} />
                          Test
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditAgentForm(agent)}
                          className="flex items-center gap-1 rounded-lg border border-[var(--color-border-strong)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
                        >
                          <Pencil size={12} />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteAgentTarget(agent)}
                          className="flex items-center gap-1 rounded-lg border border-red-500/40 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white hover:border-red-600 transition-colors"
                        >
                          <Trash2 size={12} />
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-[var(--color-muted)]">
              No agents yet. Add one above to delegate tasks.
            </p>
          )}
        </section>
      </main>

      {/* Revoke confirmation */}
      <ConfirmDialog
        open={!!revokeKeyId}
        onClose={() => setRevokeKeyId(null)}
        onConfirm={() => {
          if (revokeKeyId) revokeKeyMutation.mutate(revokeKeyId)
        }}
        title="Revoke API Key"
        message="Are you sure you want to revoke this API key? Any agents using it will immediately lose access. This cannot be undone."
        confirmLabel="Revoke Key"
      />

      {/* Remove avatar confirmation */}
      <ConfirmDialog
        open={confirmRemoveAvatar}
        onClose={() => setConfirmRemoveAvatar(false)}
        onConfirm={() => removeAvatarMutation.mutate()}
        title="Remove Photo"
        message="Remove your custom profile picture? Your generated avatar will be shown instead."
        confirmLabel="Remove Photo"
      />

      {/* Delegate agent add/edit form */}
      <Modal
        open={agentFormOpen}
        onClose={() => setAgentFormOpen(false)}
        title={editingAgent ? 'Edit agent' : 'Add agent'}
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAgentFormOpen(false)}
              className="rounded-lg border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveAgent}
              disabled={
                createAgentMutation.isPending || updateAgentMutation.isPending
              }
              className="rounded-lg bg-[var(--color-fg)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {createAgentMutation.isPending || updateAgentMutation.isPending
                ? 'Saving…'
                : editingAgent
                  ? 'Save'
                  : 'Add agent'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
              {formError}
            </div>
          )}

          <div>
            <label
              htmlFor="agent-provider"
              className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
            >
              Provider
            </label>
            <select
              id="agent-provider"
              value={formProvider}
              onChange={(e) => setFormProvider(e.target.value)}
              disabled={!!editingAgent}
              className={`${inputClass} disabled:opacity-60`}
            >
              {(delegateProviders ?? [
                { id: 'openbot', label: 'OpenBot', description: '' },
              ]).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="agent-name"
              className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
            >
              Agent name
            </label>
            <input
              id="agent-name"
              type="text"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. Verso, Milo"
              maxLength={100}
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="agent-webhook"
              className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
            >
              Webhook URL
            </label>
            <input
              id="agent-webhook"
              type="url"
              value={formWebhookUrl}
              onChange={(e) => setFormWebhookUrl(e.target.value)}
              placeholder="https://signal.openbot.run/v1/webhooks/…"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="agent-secret"
              className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
            >
              Signing secret
            </label>
            <input
              id="agent-secret"
              type="password"
              value={formSigningSecret}
              onChange={(e) => setFormSigningSecret(e.target.value)}
              placeholder={
                editingAgent ? 'Leave blank to keep current secret' : '••••••••'
              }
              autoComplete="new-password"
              className={inputClass}
            />
            {editingAgent && (
              <p className="mt-1.5 text-xs text-[var(--color-muted)]">
                Leave blank to keep current secret
              </p>
            )}
          </div>
        </div>
      </Modal>

      {/* Delete agent confirmation */}
      <ConfirmDialog
        open={!!deleteAgentTarget}
        onClose={() => setDeleteAgentTarget(null)}
        onConfirm={() => {
          if (deleteAgentTarget) {
            deleteAgentMutation.mutate(deleteAgentTarget.id, {
              onSuccess: () => toast('Agent deleted', 'destructive'),
              onError: (err) =>
                toast(
                  err instanceof Error ? err.message : 'Failed to delete agent',
                  'error',
                ),
            })
          }
        }}
        title="Delete agent"
        message={
          deleteAgentTarget
            ? `Delete "${deleteAgentTarget.name}"? Tasks already delegated to it are not affected. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
      />
    </div>
  )
}
