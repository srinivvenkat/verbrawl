import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'
import { APP_NAME } from '../engine/config'
import { showCode } from '../net/peer'

/** Where the web version lives. The installed app needs it to offer links as well as codes. */
export const WEB_ADDRESS = 'https://srinivvenkat.github.io/verbrawl/'

/** A link that opens straight into a room, or '' when there is no web page to open. */
export function webLink(code: string): string {
  const base = Capacitor.isNativePlatform() ? WEB_ADDRESS : `${location.origin}${location.pathname}${location.search}`
  return base && `${base}#join-${code}`
}

/** Opens the phone's share sheet, or copies the invite where there is none. */
export async function invite(code: string): Promise<'shared' | 'copied'> {
  const link = webLink(code)
  const text = `Play ${APP_NAME} with me. Game code: ${showCode(code)}`
  if (Capacitor.isNativePlatform()) {
    await Share.share({ text, ...(link ? { url: link } : {}) })
    return 'shared'
  }
  if (navigator.share) {
    await navigator.share({ text, url: link })
    return 'shared'
  }
  await navigator.clipboard.writeText(`${text}\n${link}`)
  return 'copied'
}
