import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'

/** Lets the web version be added to a home screen and opened offline, and makes Android's back button behave. */
export function setUpInstall(): void {
  if (Capacitor.isNativePlatform()) {
    // Going back would close the app and end a game, so it steps out of the way instead.
    void App.addListener('backButton', () => void App.minimizeApp())
    return
  }
  if (window.self !== window.top || location.protocol !== 'https:') return
  const add = (rel: string, href: string) => document.head.append(Object.assign(document.createElement('link'), { rel, href }))
  add('manifest', 'manifest.webmanifest')
  add('apple-touch-icon', 'icon-192.png')
  navigator.serviceWorker?.register('sw.js').catch(() => {})
}
