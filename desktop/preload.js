const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'app:' && location.host === 'study') {
  contextBridge.exposeInMainWorld('labBridge', {
    begin: (randomId, testTotal) => ipcRenderer.invoke('begin', randomId, testTotal),
    expressRecap: () => ipcRenderer.invoke('express-recap'),
    appendTrial: row => {
      const error = ipcRenderer.sendSync('trial', row);
      if (error) throw new Error(error);
    },
    finish: csv => ipcRenderer.invoke('finish', csv)
  });
} else if (location.href === 'app://class/class.html') {
  contextBridge.exposeInMainWorld('classDisplay', {
    onReveal: callback => ipcRenderer.on('class-reveal', (_event, card) => callback(card)),
    onResults: callback => ipcRenderer.on('class-results', (_event, answers) => callback(answers))
  });
} else if (location.protocol === 'app:' && location.host === 'desk') {
  const actions = {
    displays: 'displays', summary: 'summary', expressHistory: 'express-history', start: 'start', home: 'home', export: 'export', openData: 'open-data',
    setStartingList: 'starting-list', reset: 'reset-counter', simulate: 'simulate-next'
  };
  contextBridge.exposeInMainWorld('desk', {
    ...Object.fromEntries(Object.entries(actions).map(([name, channel]) => [name, (...args) => ipcRenderer.invoke(channel, ...args)])),
    supportsSidecar: process.platform === 'darwin',
    onDisplaysChanged: callback => ipcRenderer.on('displays-changed', () => callback())
  });
}
