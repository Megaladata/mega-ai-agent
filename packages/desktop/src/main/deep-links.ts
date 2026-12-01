import type { PendingDeepLinks } from "../preload/types"

// Windows passes mega-ai-agent://dashboard?… to the app as mega-ai-agent://dashboard/?…
export const protocolUrls = (argv: string[]) =>
  argv
    .filter((arg) => arg.startsWith("mega-ai-agent://"))
    .map((url) => url.replace(/^mega-ai-agent:\/\/dashboard\/\?/, "mega-ai-agent://dashboard?"))

export function createDeepLinkQueue(argv: string[]) {
  const urls = protocolUrls(argv)
  let startup: PendingDeepLinks = {
    urls,
    coldDashboard: urls.find((url) => url.startsWith("mega-ai-agent://dashboard?")),
  }
  const pending = new WeakMap<object, PendingDeepLinks>()
  return {
    add(window: object | undefined, urls: string[]) {
      const links = window ? (pending.get(window) ?? { urls: [] }) : startup
      links.urls.push(...urls)
      if (window) pending.set(window, links)
      // The window restored for queued links is a new renderer, as on a cold start.
      if (!window) links.coldDashboard ??= urls.find((url) => url.startsWith("mega-ai-agent://dashboard?"))
    },
    restore(window: object) {
      pending.set(window, startup)
      startup = { urls: [] }
    },
    take(window: object) {
      const links = pending.get(window) ?? { urls: [] }
      pending.delete(window)
      return links
    },
  }
}
