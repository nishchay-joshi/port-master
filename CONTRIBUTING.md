# Contributing to Port Master

Bug reports, ideas and pull requests are welcome. For anything bigger than a small fix, please open an issue first so we can agree on the approach.

## Set up

You need Node.js 22 and VS Code. On Linux you also need `ss`, from the `iproute2` package.

    git clone https://github.com/nishchay-joshi/port-master.git
    cd port-master
    npm ci

Open the folder in VS Code and press F5 to run the extension in a new window.

## Where things are

| Path | What it does |
|---|---|
| `src/scanners/` | Finds listening ports, one file per operating system |
| `src/view/` | Sidebar rows, groups and labels |
| `src/commands.ts` | Stop, restart, Kill Port and pinning |
| `src/relaunch.ts` | Works out how to run a command again |
| `src/protected.ts` | System processes that must not be stopped |
| `test/parsers.test.ts` | Tests for parsing, labels and protected processes |
| `test/e2e.js` | Runs the built extension against real processes |

## Before you open a pull request

    npm run check
    npm test
    npm run build
    node test/e2e.js --no-keep

The end-to-end test starts its own servers and only stops those. GitHub Actions runs the same checks on Windows, Linux and macOS.

Those tests use a stand-in for VS Code, so if you change a button, menu or dialog, please try it in VS Code too.

## Guidelines

- Keep each pull request to one change, and add a test for it where you can.
- Never stop a process without asking the user first.
- Run system tools with `execFile` and an argument list, not through a shell. Restart is the exception, because it has to replay a command.
- Avoid new runtime dependencies. There are none today.
- Add user-visible changes to `CHANGELOG.md` under "Unreleased".
- Write commit messages as short instructions, such as "Add Kill Port command".

By contributing, you agree that your work is released under the [MIT License](LICENSE).
