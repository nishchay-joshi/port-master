# Port Master

A VS Code sidebar that lists listening TCP ports as `port · process · command line`, with a button to stop the process.

## Install

    code --install-extension port-master-0.1.0.vsix

## Develop

    npm install
    npm test
    npm run check

Press F5 to run it in a new VS Code window. `npm run package` rebuilds the .vsix.

## Behaviour

| OS      | Ports from    | Command line from | Stop with   |
|---------|---------------|-------------------|-------------|
| Windows | netstat       | PowerShell        | taskkill /F |
| macOS   | lsof          | ps                | SIGTERM     |
| Linux   | ss            | /proc             | SIGTERM     |

- Ports listed in the `portMaster.pinnedPorts` setting appear first, with a star.
- **Port Master: Kill Port…** in the command palette stops whatever holds a port number.
- Restart asks for a folder, then reruns the command there in a new terminal. The old environment
  variables are not restored, and on macOS arguments that contain spaces may not survive.
- Rows show paths as file names. Hover a row for the full command line.
- The list updates when you first open it, when you press refresh and after you stop a process.
- Stopping asks first, and closes every port that process holds.
- Without admin rights, other users' processes may show as "unknown" or "unavailable". On macOS they may not appear at all.
