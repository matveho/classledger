import { contextBridge, ipcRenderer } from 'electron'
import type { LedgerApi } from '../shared/model'

const api: LedgerApi = {
  state: () => ipcRenderer.invoke('ledger:state'),
  mutate: (command) => ipcRenderer.invoke('ledger:mutate', command),
  info: () => ipcRenderer.invoke('ledger:info'),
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
