# Port Master

See which processes are listening on your TCP ports, then stop or restart them without leaving VS Code.

## Features

- **Port list in the sidebar:** each row shows `port · process · command`. Hover for the PID and full command line.
- **Stop a process:** always asks first, and names every port that will close.
- **Kill Port:** run **Port Master: Kill Port…** from the command palette and type a port number.
- **Pinned ports:** your project's ports are listed first, marked with a star. Right-click a row to pin or unpin it.
- **Protected system processes:** ones your computer needs, such as `svchost` or `systemd`, sit in their own collapsed group at the bottom. They have no stop or restart button, and Kill Port refuses them.
- **Restart:** choose a folder, confirm, and the command runs again in a new terminal.

## Getting started

1. Click the plug icon in the activity bar.
2. Hover a row to see the restart and stop buttons.
3. Press the refresh button to update the list.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `portMaster.pinnedPorts` | `[]` | Ports to list first |

```json
"portMaster.pinnedPorts": [3000, 5173, 8000]
```

Pinning from a row edits this list. A new list is saved in the open project's settings. If you already have one in your user settings, it is updated there.

## Platform support

| OS      | Ports from | Command line from | Stop with     | Tested |
|---------|------------|-------------------|---------------|--------|
| Windows | netstat    | PowerShell        | `taskkill /F` | Automated, plus the port list checked in VS Code |
| Linux   | ss         | /proc             | `SIGTERM`     | Automated |
| macOS   | lsof       | ps                | `SIGTERM`     | Automated |

The automated tests run the extension against real processes, with a stand-in for VS Code itself.

Linux needs `ss` (from `iproute2`) installed.

## Limits

**Listing**
- Only listening TCP ports. UDP is not shown.
- The list does not update by itself. It refreshes when first opened, when you press refresh, and after you stop or restart something.
- Without admin rights, other users' processes may show as "unknown" or "unavailable". On macOS they may not appear at all.
- With Remote SSH, WSL or dev containers, expect to see the ports of the machine VS Code is connected to, not your local one. This is not yet tested.

**Stopping**
- On Windows the process is force-closed, so it cannot save or clean up first.
- On macOS and Linux a process may ignore the request. Port Master tells you if it is still listening.
- Only the listening process is stopped. A wrapper such as `npm` or `nodemon` may stay running or start it again.
- The protected list covers common system processes, not every important one. Databases and other services can still be stopped.
- A Docker published port belongs to Docker's own process. Stopping it can disrupt Docker.

**Restarting**
- Environment variables from the original terminal are lost.
- You choose the folder, because the original one is not detected.
- It reruns the listening process's command, not the script that started it (for example `npm run dev`).
- On Windows the command runs through `cmd`.
- On macOS, arguments that contain spaces or shell characters may not survive.

## Privacy

Port Master has no telemetry and sends nothing over the network. Command lines can contain passwords or tokens, so take care when sharing your screen.

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and tests.

## Credits

Extension icon: ["Serial Port"](https://thenounproject.com/icon/serial-port-6668572/) by Anditii Creative from [Noun Project](https://thenounproject.com), used under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Changes: recolored, slightly thicker lines, and a navy background.

## License

[MIT](LICENSE)
