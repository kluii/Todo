/// <reference types="vite/client" />
import * as React from 'react'
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getRequestUrl } from '@tanstack/react-start/server'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import appCss from '~/styles/app.css?url'
import { themeInitScript } from '~/hooks/use-theme'
import { ToastProvider } from '~/components/Toast'
import { resolveSiteOrigin } from '~/lib/site-origin'

/**
 * Resolve the public site origin on the server for absolute OG image URLs.
 * Prefers APP_URL / BETTER_AUTH_URL env vars, then the incoming request
 * origin (honoring X-Forwarded-Proto/Host behind reverse proxies).
 */
const getSiteOrigin = createServerFn({ method: 'GET' }).handler(
  (): string | null => {
    const envUrl = process.env.APP_URL ?? process.env.BETTER_AUTH_URL
    let requestOrigin: string | null = null
    try {
      requestOrigin = getRequestUrl({
        xForwardedHost: true,
        xForwardedProto: true,
      }).origin
    } catch {
      requestOrigin = null
    }
    return resolveSiteOrigin(envUrl, requestOrigin)
  },
)

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
}>()({
  loader: async () => {
    const siteOrigin = await getSiteOrigin()
    return { siteOrigin }
  },
  head: ({ loaderData }) => {
    const origin = loaderData?.siteOrigin ?? null
    const ogImage = origin
      ? `${origin}/api/og/default`
      : '/api/og/default'
    return {
      meta: [
        { charSet: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { title: 'Klui Todo' },
        {
          name: 'description',
          content: 'Open-source, self-hosted personal todo & week agenda.',
        },
        { property: 'og:title', content: 'Klui Todo' },
        {
          property: 'og:description',
          content: 'Open-source, self-hosted personal todo & week agenda.',
        },
        { property: 'og:type', content: 'website' },
        ...(origin ? [{ property: 'og:url', content: origin }] : []),
        { property: 'og:image', content: ogImage },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { property: 'og:image:alt', content: 'Klui Todo' },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: 'Klui Todo' },
        {
          name: 'twitter:description',
          content: 'Open-source, self-hosted personal todo & week agenda.',
        },
        { name: 'twitter:image', content: ogImage },
      ],
      links: [
        { rel: 'stylesheet', href: appCss },
        { rel: 'icon', type: 'image/png', href: '/favicon.png' },
        { rel: 'apple-touch-icon', href: '/favicon.png' },
      ],
      scripts: [
        {
          // Apply persisted theme before first paint to prevent FOUC.
          children: themeInitScript,
        },
      ],
    }
  },
  component: RootComponent,
})

function RootComponent() {
  const { queryClient } = Route.useRouteContext()
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RootDocument>
          <Outlet />
        </RootDocument>
      </ToastProvider>
    </QueryClientProvider>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
