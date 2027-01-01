import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import './styles/index.scss'
import App from './App.tsx'
import { store } from './store'
import { healViewportOnIos } from './services/iosViewport'
import { I18nProvider } from './i18n/I18nProvider'
import { installPrintTheme } from './hooks/useTheme'
import { hasUnsentText, watchForUpdate } from './services/appUpdate'
import { keepVoteClock } from './services/pathway/voteClock'
import UpdateNotice from './components/shared/UpdateNotice'
import CutLinkNotice from './components/shared/CutLinkNotice'
import { expandShortLinkInPlace } from './utils/shortLink'
import { invitePath, isCutInvite } from './utils/inviteMessage'
import { watchInviteEntries } from './utils/inviteHistory'
import { watchInstallPrompt } from './services/installPrompt'

installPrintTheme()
// iPhone: the screen back to full size after a keyboard or date picker closes (services/iosViewport.ts).
healViewportOnIos()
// A short share link (/i#…, /j#…, /r#…, /v#…) becomes the address it stands for, on this device.
const cutShort = expandShortLinkInPlace(invitePath)
// Back never returns to an invitation opened before a sign-out. Before the router, which reads the same address.
watchInviteEntries(import.meta.env.BASE_URL, hasUnsentText)
const cutLink = cutShort ?? (isCutInvite(window.location.pathname, window.location.search, window.location.hash) ? 'invite' : null)
// A publish while a page is open: reload once, or ask (services/appUpdate.ts).
watchForUpdate()
// Whether a vote is over is judged by the site's clock, not only this device's (services/pathway/voteClock.ts).
keepVoteClock(import.meta.env.BASE_URL)
// Android and computers: keep the browser's "add to home screen" offer for the welcome steps (services/installPrompt.ts).
watchInstallPrompt()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      <I18nProvider>
        <UpdateNotice />
        <CutLinkNotice kind={cutLink} />
        <App />
      </I18nProvider>
    </Provider>
  </StrictMode>,
)
