import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type AndurilApi } from '@shared/types'

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: AndurilApi = {
  getMeetings: () => ipcRenderer.invoke(IPC.getMeetings),
  setExpanded: (expanded) => ipcRenderer.invoke(IPC.setExpanded, expanded),
  getTasks: () => ipcRenderer.invoke(IPC.getTasks),
  saveTask: (input) => ipcRenderer.invoke(IPC.saveTask, input),
  setTaskStatus: (id, status) => ipcRenderer.invoke(IPC.setTaskStatus, id, status),
  deleteTask: (id) => ipcRenderer.invoke(IPC.deleteTask, id),
  getSharedStatus: () => ipcRenderer.invoke(IPC.getSharedStatus),
  setSharedConfig: (url, publishableKey) => ipcRenderer.invoke(IPC.setSharedConfig, url, publishableKey),
  sharedSignIn: () => ipcRenderer.invoke(IPC.sharedSignIn),
  sharedSignOut: () => ipcRenderer.invoke(IPC.sharedSignOut),
  getSharedState: () => ipcRenderer.invoke(IPC.getSharedState),
  refreshShared: () => ipcRenderer.invoke(IPC.refreshShared),
  onSharedChanged: (listener) => subscribe(IPC.sharedChanged, listener),
  sharedAction: (action) => ipcRenderer.invoke(IPC.sharedAction, action),
  getNod: () => ipcRenderer.invoke(IPC.getNod),
  setNodRepo: (url) => ipcRenderer.invoke(IPC.setNodRepo, url),
  syncNod: () => ipcRenderer.invoke(IPC.syncNod),
  askNod: (input) => ipcRenderer.invoke(IPC.askNod, input),
  onNodChanged: (listener) => subscribe(IPC.nodChanged, listener),
  onTasksChanged: (listener) => subscribe(IPC.tasksChanged, listener),
  onMeetingsChanged: (listener) => subscribe(IPC.meetingsChanged, listener),
  onReminder: (listener) => subscribe(IPC.reminder, listener),
  onFocusShared: (listener) => subscribe(IPC.focusShared, () => listener()),
  getMeetBot: () => ipcRenderer.invoke(IPC.getMeetBot),
  meetBotStart: (meetingId) => ipcRenderer.invoke(IPC.meetBotStart, meetingId),
  meetBotStop: () => ipcRenderer.invoke(IPC.meetBotStop),
  setMeetSettings: (input) => ipcRenderer.invoke(IPC.setMeetSettings, input),
  meetBotSignIn: () => ipcRenderer.invoke(IPC.meetBotSignIn),
  onMeetBotChanged: (listener) => subscribe(IPC.meetBotChanged, listener)
}

contextBridge.exposeInMainWorld('anduril', api)
