import { app, BrowserWindow, shell, ipcMain, Tray, Menu, nativeImage, PrinterInfo, powerMonitor } from 'electron'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import { autoUpdater } from 'electron-updater'
import { rollPage } from './roll-page'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))

const DIST_PATH = path.join(__dirname, '../dist')
const PUBLIC_PATH = app.isPackaged
  ? DIST_PATH
  : path.join(__dirname, '../public')

const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null

// ─── Window ────────────────────────────────────────────────────────────────

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 600,
    icon: path.join(PUBLIC_PATH, 'favicon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      nodeIntegration: false,
      contextIsolation: true,
    },
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 16 },
    show: false,
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())

  // Minimise to tray on close instead of quitting
  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https:')) shell.openExternal(url)
    return { action: 'deny' }
  })

  if (VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(VITE_DEV_SERVER_URL)
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(path.join(DIST_PATH, 'index.html'))
  }
}

// ─── System Tray ───────────────────────────────────────────────────────────

function createTray() {
  const iconPath = path.join(PUBLIC_PATH, 'favicon.png')
  const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
  tray = new Tray(icon)
  tray.setToolTip('UC-Ultra POS')

  const menu = Menu.buildFromTemplate([
    {
      label: 'Open UC-Ultra POS',
      click: () => {
        mainWindow?.show()
        mainWindow?.focus()
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.isQuitting = true
        app.quit()
      },
    },
  ])

  tray.setContextMenu(menu)

  tray.on('double-click', () => {
    mainWindow?.show()
    mainWindow?.focus()
  })
}

// ─── Thermal Printing ──────────────────────────────────────────────────────

// List all printers available on the OS
ipcMain.handle('get-printers', async (): Promise<PrinterInfo[]> => {
  if (!mainWindow) return []
  return mainWindow.webContents.getPrintersAsync()
})

/**
 * Print a slip through the main process, to a named printer or the default.
 *
 * This exists because the renderer's own `window.print()` is not equivalent:
 * Chromium in a normal browser honours `@page { margin: 0 }`, but Electron's
 * print path applies its default page margins regardless, which inset the slip
 * and push its right edge outside an 80mm head's 72mm print window — the last
 * character of every line is then physically cut off. Forcing
 * `marginType: 'none'` here is the only place that can be set.
 *
 * `silent` defaults to false so the cashier still chooses the printer.
 */
ipcMain.handle('print-receipt', async (_event, html: string, printerName?: string, silent = false) => {
  return new Promise((resolve, reject) => {
    const win = new BrowserWindow({
      show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true },
    })

    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)

    win.webContents.once('did-finish-load', () => {
      const options: Electron.WebContentsPrintOptions = {
        silent,
        printBackground: true,
        // Thermal printers typically use 80mm roll — no margins
        margins: { marginType: 'none' },
        ...(printerName ? { deviceName: printerName } : {}),
      }

      win.webContents.print(options, (success, reason) => {
        win.destroy()
        if (success) resolve({ success: true })
        else reject(new Error(reason))
      })
    })
  })
})

/**
 * A receipt straight to the printer the shop chose (Settings → Receipt →
 * Printer), with no print window.
 *
 * ⚠️ The page size is always given. Electron falls back to A4 when it isn't,
 * and a silent job never asks the printer for its own paper, so a roll would
 * feed a 297mm sheet per bill. A roll's page is as long as the slip itself.
 */
ipcMain.handle('print-slip', async (_event, html: string, printerName: string, paper: string) => {
  const htmlFile = path.join(app.getPath('temp'), `ucultra-slip-${Date.now()}.html`)
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: false, contextIsolation: true } })
  try {
    const printers = await win.webContents.getPrintersAsync()
    if (!printers.some((p) => p.name === printerName)) return { success: false, reason: 'printer-missing' }
    await fs.promises.writeFile(htmlFile, html, 'utf8')
    await win.loadFile(htmlFile)
    const options: Electron.WebContentsPrintOptions = { silent: true, printBackground: true, deviceName: printerName }
    if (paper !== 'roll') {
      // 'a4', 'a4-landscape', 'a5', 'a5-landscape' (lib/receipt-paper).
      options.pageSize = paper.startsWith('a5') ? 'A5' : 'A4'
      options.landscape = paper.endsWith('-landscape')
    } else {
      const px: number = await win.webContents.executeJavaScript('Math.ceil(document.body.getBoundingClientRect().height)')
      options.margins = { marginType: 'none' }
      options.pageSize = rollPage(px)
    }
    return await new Promise<{ success: boolean; reason?: string }>((resolve) => {
      win.webContents.print(options, (success, reason) => resolve(success ? { success: true } : { success: false, reason }))
    })
  } catch (e) {
    return { success: false, reason: e instanceof Error ? e.message : String(e) }
  } finally {
    win.destroy()
    fs.promises.unlink(htmlFile).catch(() => {})
  }
})

/**
 * Barcode stickers. Like a receipt, but the page is the LABEL: without an
 * explicit size Electron lays the page out on the printer's default paper, so
 * a sticker page that doesn't match the roll prints across the gap between two
 * labels and every label after it drifts further. Margins are forced to none
 * for the same reason as receipts. Not silent — the shop picks the label printer.
 */
ipcMain.handle('print-label', async (_event, html: string, widthMm: number, heightMm: number) => {
  const microns = (mm: number) => Math.max(353, Math.round(Number(mm) * 1000))
  const htmlFile = path.join(app.getPath('temp'), `ucultra-label-${Date.now()}.html`)
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: false, contextIsolation: true } })
  try {
    await fs.promises.writeFile(htmlFile, html, 'utf8')
    await win.loadFile(htmlFile)
    return await new Promise<{ success: boolean; reason?: string }>((resolve) => {
      win.webContents.print({
        silent: false,
        printBackground: true,
        margins: { marginType: 'none' },
        pageSize: { width: microns(widthMm), height: microns(heightMm) },
      }, (success, reason) => resolve(success ? { success: true } : { success: false, reason }))
    })
  } catch (e) {
    return { success: false, reason: e instanceof Error ? e.message : String(e) }
  } finally {
    win.destroy()
    fs.promises.unlink(htmlFile).catch(() => {})
  }
})

// ─── A4 documents (reports, statements, count sheets) ──────────────────────

/**
 * Reports and statements are NOT sent to a printer. They are rendered to an A4
 * PDF and opened in the system's default PDF viewer (Edge / Acrobat on
 * Windows), where the shop can print to any printer or save the file.
 *
 * ⚠️ Why not print directly: `window.print()` laid the page out on the chosen
 * printer's default paper, so with an 80mm receipt printer an A4 report came
 * out 80mm wide (SHAMSHER CORPORATION); and printing from a hidden window
 * silently did nothing on at least one till. A PDF is always A4, always opens,
 * and the viewer's own print dialog is the one the shop already knows.
 */
const A4_PDF: Electron.PrintToPDFOptions = {
  pageSize: 'A4',
  printBackground: true,
  preferCSSPageSize: true,
  margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
}

async function openPdf(data: Buffer, name: string): Promise<{ success: boolean; path?: string; reason?: string }> {
  const safe = name.replace(/[^\w.-]+/g, '-').slice(0, 60) || 'document'
  const file = path.join(app.getPath('temp'), `ucultra-${safe}-${Date.now()}.pdf`)
  await fs.promises.writeFile(file, data)
  const error = await shell.openPath(file)
  return error ? { success: false, path: file, reason: error } : { success: true, path: file }
}

// The page that asked — the Reports screen (its print CSS shows only the report).
ipcMain.handle('print-current-page-a4', async (event, name?: string) => {
  try {
    const data = await event.sender.printToPDF(A4_PDF)
    return await openPdf(data, name || 'report')
  } catch (e) {
    return { success: false, reason: e instanceof Error ? e.message : String(e) }
  }
})

// A ready-made A4 document (ledger statements, shelf count sheets). Loaded from
// a temp file rather than a data: URL, which has a size limit.
ipcMain.handle('print-document-a4', async (_event, html: string, name?: string) => {
  const htmlFile = path.join(app.getPath('temp'), `ucultra-print-${Date.now()}.html`)
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: false, contextIsolation: true } })
  try {
    await fs.promises.writeFile(htmlFile, html, 'utf8')
    await win.loadFile(htmlFile)
    const data = await win.webContents.printToPDF(A4_PDF)
    return await openPdf(data, name || 'statement')
  } catch (e) {
    return { success: false, reason: e instanceof Error ? e.message : String(e) }
  } finally {
    win.destroy()
    fs.promises.unlink(htmlFile).catch(() => {})
  }
})

// ─── Auto-updater ──────────────────────────────────────────────────────────

type UpdateState = {
  status: 'idle' | 'checking' | 'available' | 'downloaded' | 'none' | 'error'
  version?: string
  percent?: number
  message?: string
}

/**
 * The renderer mounts a second or two after the main process starts checking,
 * and a cached update finishes downloading almost instantly — so the events
 * routinely fired before anyone was listening and the pill never appeared.
 * Keep the last state here and let the renderer read it on mount.
 */
let updateState: UpdateState = { status: 'idle' }

const setUpdateState = (next: UpdateState) => {
  updateState = next
  mainWindow?.webContents.send('update-state', next)
}

autoUpdater.on('checking-for-update', () => setUpdateState({ status: 'checking' }))

autoUpdater.on('update-available', (info) => {
  setUpdateState({ status: 'available', version: info.version, percent: 0 })
  mainWindow?.webContents.send('update-available', info.version)
})

autoUpdater.on('download-progress', (p) => {
  setUpdateState({ status: 'available', version: updateState.version, percent: Math.round(p.percent) })
})

autoUpdater.on('update-not-available', () => setUpdateState({ status: 'none' }))

autoUpdater.on('update-downloaded', (info) => {
  setUpdateState({ status: 'downloaded', version: info.version })
  mainWindow?.webContents.send('update-downloaded', info.version)
})

// Without this the updater fails silently — a bad manifest, a network block or
// a signature mismatch looked exactly like "no update available".
autoUpdater.on('error', (err) => {
  console.error('[updater]', err)
  setUpdateState({ status: 'error', message: err?.message ?? String(err) })
})

ipcMain.handle('get-update-state', () => updateState)

ipcMain.handle('check-for-updates', async (): Promise<UpdateState> => {
  if (!app.isPackaged) return { status: 'error', message: 'Updates only run in the installed app, not in dev.' }
  try {
    const result = await autoUpdater.checkForUpdates()
    // checkForUpdates resolves before the download finishes; the events above
    // carry it the rest of the way.
    if (!result) return updateState
    return updateState.status === 'idle' ? { status: 'checking' } : updateState
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    setUpdateState({ status: 'error', message })
    return updateState
  }
})

ipcMain.on('install-update', () => {
  // Bypass the minimise-to-tray close handler so the updater can quit
  app.isQuitting = true
  autoUpdater.quitAndInstall()
})

ipcMain.handle('get-app-version', () => app.getVersion())

// ─── Google OAuth deep link (ucultra://auth?token=…&state=…) ────────────────

const PROTOCOL = 'ucultra'
let pendingOAuth: { token?: string; state?: string; error?: string } | null = null

function registerProtocol() {
  // In dev the runner is the electron binary, so the launch args must be passed
  // explicitly for the OS to route the protocol back to this instance.
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])])
  } else {
    app.setAsDefaultProtocolClient(PROTOCOL)
  }
}

function handleDeepLink(url?: string) {
  if (!url || !url.startsWith(`${PROTOCOL}://`)) return
  try {
    const u = new URL(url)
    if (u.host !== 'auth') return
    pendingOAuth = {
      token: u.searchParams.get('token') ?? undefined,
      state: u.searchParams.get('state') ?? undefined,
      error: u.searchParams.get('error') ?? undefined,
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
      mainWindow.webContents.send('oauth-callback', pendingOAuth)
    }
  } catch {
    /* ignore malformed links */
  }
}

// Open a URL in the user's default browser (used to start Google sign-in).
ipcMain.handle('open-external', (_e, url: string) => shell.openExternal(url))

// A pre-filled WhatsApp chat (receipts, slips, khata reminders). wa.me always
// lands on a web page before handing off to the app, so WhatsApp Web flashed
// up on every send. When something handles whatsapp:// (WhatsApp Desktop on
// Windows or macOS) open it directly; only fall back to wa.me when nothing does.
ipcMain.handle('open-whatsapp', async (_e, to: string, text: string) => {
  const phone = String(to ?? '').replace(/\D/g, '')
  if (phone.length < 8) return 'invalid'
  const body = encodeURIComponent(String(text ?? ''))
  if (app.getApplicationNameForProtocol('whatsapp://')) {
    try {
      await shell.openExternal(`whatsapp://send?phone=${phone}&text=${body}`)
      return 'app'
    } catch {
      /* the handler is registered but wouldn't start — use the web */
    }
  }
  await shell.openExternal(`https://wa.me/${phone}?text=${body}`)
  return 'web'
})

// The renderer pulls any deep link that arrived before it was listening
// (e.g. a cold start launched by the protocol).
ipcMain.handle('consume-pending-oauth', () => {
  const p = pendingOAuth
  pendingOAuth = null
  return p
})

// macOS delivers the deep link through open-url.
app.on('open-url', (event, url) => {
  event.preventDefault()
  handleDeepLink(url)
})

// Only one instance may own the protocol; the OS hands the link to it.
const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    // Windows/Linux deliver the deep link as a CLI arg to the second instance.
    handleDeepLink(argv.find((a) => a.startsWith(`${PROTOCOL}://`)))
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })
}

// ─── App lifecycle ─────────────────────────────────────────────────────────

app.on('window-all-closed', () => {
  // On macOS keep app running in tray even when all windows are closed
  if (process.platform !== 'darwin') {
    // Only quit if the user chose Quit from the tray menu
    if (app.isQuitting) app.quit()
  }
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
  else mainWindow?.show()
})

app.on('before-quit', () => {
  app.isQuitting = true
})

/**
 * The application menu, set explicitly on every platform.
 *
 * ⚠️⚠️ It must not claim Ctrl/Cmd+W or Ctrl/Cmd+N. The till uses them — WhatsApp
 * and new sale — and a menu accelerator is handled before the page ever sees
 * the key. Electron's default menu puts "Close" (Ctrl/Cmd+W) under Window, and
 * macOS's under File, so the default would close the whole window the moment a
 * cashier pressed the WhatsApp key. That is why there is no Close item: the
 * window still closes from its own title-bar button, and Cmd+Q still quits.
 * No Alt-letter mnemonics either, so a menu can't open on an Alt key.
 */
function setApplicationMenu() {
  const isMac = process.platform === 'darwin'
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : [{ label: 'File', submenu: [{ role: 'quit' as const }] }]),
    { role: 'editMenu' },
    { role: 'viewMenu' },
    {
      label: 'Window',
      submenu: isMac
        ? [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
        : [{ role: 'minimize' }],
    },
    {
      role: 'help',
      submenu: [
        {
          label: 'Learn More',
          click: () => { void shell.openExternal('https://electronjs.org') },
        },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

app.whenReady().then(() => {
  setApplicationMenu()
  registerProtocol()
  createWindow()
  createTray()

  // Tell the page when the computer locks or sleeps, so it stops syncing (every
  // sync keeps the shared database awake) and catches up when it comes back.
  for (const state of ['lock-screen', 'unlock-screen', 'suspend', 'resume'] as const) {
    powerMonitor.on(state as 'suspend', () => {
      mainWindow?.webContents.send('power-state', state.replace('-screen', ''))
    })
  }

  // Cold start via the protocol (Windows/Linux pass the URL in argv).
  handleDeepLink(process.argv.find((a) => a.startsWith(`${PROTOCOL}://`)))

  if (app.isPackaged) {
    autoUpdater.checkForUpdatesAndNotify()
    // Long-running POS sessions: re-check every hour so the update
    // banner appears without needing an app restart
    setInterval(() => autoUpdater.checkForUpdatesAndNotify().catch(() => {}), 60 * 60 * 1000)
  }
})

// Augment app type to carry the isQuitting flag
declare module 'electron' {
  interface App {
    isQuitting: boolean
  }
}
app.isQuitting = false
