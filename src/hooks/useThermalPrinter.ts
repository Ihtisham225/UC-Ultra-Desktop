import { useState, useEffect } from 'react'

interface PrinterInfo {
  name: string
  displayName?: string
  description?: string
  status?: number
  isDefault?: boolean
}

export interface UpdateState {
  status: 'idle' | 'checking' | 'available' | 'downloaded' | 'none' | 'error'
  version?: string
  percent?: number
  message?: string
}

declare global {
  interface Window {
    electronAPI?: {
      getPrinters: () => Promise<PrinterInfo[]>
      printSlip?: (html: string, printerName: string, paper: 'roll' | 'a4') => Promise<{ success: boolean; reason?: string }>
      printReceipt: (html: string, printerName?: string, silent?: boolean) => Promise<void>
      printCurrentPageA4?: (name?: string) => Promise<{ success: boolean; path?: string; reason?: string }>
      printDocumentA4?: (html: string, name?: string) => Promise<{ success: boolean; path?: string; reason?: string }>
      printLabel?: (html: string, widthMm: number, heightMm: number) => Promise<{ success: boolean; reason?: string }>
      platform?: string
      onUpdateAvailable?: (cb: (version: string) => void) => void
      onUpdateDownloaded?: (cb: (version: string) => void) => void
      onUpdateState?: (cb: (state: UpdateState) => void) => void
      getUpdateState?: () => Promise<UpdateState>
      checkForUpdates?: () => Promise<UpdateState>
      installUpdate?: () => void
      getAppVersion?: () => Promise<string>
      openExternal?: (url: string) => Promise<void>
      onOAuthCallback?: (cb: (data: { token?: string; state?: string; error?: string }) => void) => void
      consumePendingOAuth?: () => Promise<{ token?: string; state?: string; error?: string } | null>
      /** Computer locked / unlocked / asleep / awake. Returns the unsubscribe. */
      onPowerState?: (cb: (state: 'lock' | 'unlock' | 'suspend' | 'resume') => void) => () => void
    }
  }
}

export function useThermalPrinter() {
  const [printers, setPrinters] = useState<PrinterInfo[]>([])
  const [selectedPrinter, setSelectedPrinter] = useState<string>('')
  const [printing, setPrinting] = useState(false)

  const isDesktop = typeof window !== 'undefined' && !!window.electronAPI

  useEffect(() => {
    if (!isDesktop) return
    window.electronAPI!.getPrinters().then((list) => {
      setPrinters(list)
      const thermal = list.find(
        (p) =>
          p.name.toLowerCase().includes('thermal') ||
          p.name.toLowerCase().includes('receipt') ||
          p.name.toLowerCase().includes('pos') ||
          p.name.toLowerCase().includes('xprinter') ||
          p.name.toLowerCase().includes('epson') ||
          p.name.toLowerCase().includes('star')
      )
      setSelectedPrinter(thermal?.name ?? list[0]?.name ?? '')
    })
  }, [isDesktop])

  async function printReceipt(html: string, printerName?: string) {
    if (!isDesktop) {
      const w = window.open('', '_blank')
      if (w) {
        w.document.write(html)
        w.document.close()
        w.print()
      }
      return
    }
    setPrinting(true)
    try {
      await window.electronAPI!.printReceipt(html, printerName ?? selectedPrinter)
    } finally {
      setPrinting(false)
    }
  }

  return { printers, selectedPrinter, setSelectedPrinter, printReceipt, printing, isDesktop }
}
