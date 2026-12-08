import { contextBridge, ipcRenderer } from 'electron'
import type { LedgerApi } from '../shared/model'

const api: LedgerApi = {
  state: () => ipcRenderer.invoke('ledger:state'),
  mutate: (command) => ipcRenderer.invoke('ledger:mutate', command),
  info: () => ipcRenderer.invoke('ledger:info'),
  updateStatus: () => ipcRenderer.invoke('ledger:updateStatus'),
  checkUpdate: () => ipcRenderer.invoke('ledger:checkUpdate'),
  installUpdate: () => ipcRenderer.invoke('ledger:installUpdate'),
  contextMenu: (request) => ipcRenderer.invoke('ledger:contextMenu', request),
  onPreviewContextMenu: (callback) => {
    ipcRenderer.on('ledger:previewContextMenu', callback)
    return () => ipcRenderer.removeListener('ledger:previewContextMenu', callback)
  },
  onUpdate: (callback) => {
    const listener = (_event: unknown, status: Parameters<typeof callback>[0]) => callback(status)
    ipcRenderer.on('ledger:update', listener)
    return () => ipcRenderer.removeListener('ledger:update', listener)
  },
  exportPdf: (id) => ipcRenderer.invoke('ledger:exportPdf', id),
  copyEmail: (id) => ipcRenderer.invoke('ledger:copyEmail', id),
  backup: () => ipcRenderer.invoke('ledger:backup'),
  restore: () => ipcRenderer.invoke('ledger:restore'),
  openDataFolder: () => ipcRenderer.invoke('ledger:openDataFolder'),
  onChanged: (callback) => {
    ipcRenderer.on('ledger:changed', callback)
    return () => ipcRenderer.removeListener('ledger:changed', callback)
  },
}
contextBridge.exposeInMainWorld('ledger', api)
