const { app, BrowserWindow, session, shell } = require('electron')
const path = require('path')
const fs = require('fs')

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
app.commandLine.appendSwitch('enable-features', 'WebMIDI')

function createWindow() {
  const iconPath = path.join(__dirname, '../dist/icon.png')
  const window = new BrowserWindow({
    width: 1366,
    height: 820,
    title: 'dj.ncay Pro',
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    ...(fs.existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  window.setMenuBarVisibility(false)

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  const devServerUrl = process.env.VITE_DEV_SERVER_URL
  if (devServerUrl && !app.isPackaged) {
    window.loadURL(devServerUrl)
  } else {
    window.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(['media', 'midi', 'midi-sysex', 'audioCapture'].includes(permission))
  })
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
