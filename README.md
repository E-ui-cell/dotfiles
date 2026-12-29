# dotfiles

Personal cross-platform dotfiles, automation scripts (`.cmd`, `.bat`, `.ps1`, `.sh`, `.js`, `.py`), browser configs/userscripts, Windows registry tweaks (`.reg`), and quick references.

## Structure

```text
dotfiles/
├── apps/                       # Per-program configs & dotfiles
│   ├── browsers/
│   │   ├── supermium/          # Flags, launch scripts, prefs, extension lists
│   │   ├── chromium/           # Shared Chromium policies, flags, notes
│   │   └── firefox/            # user.js, userChrome.css, policies
│   ├── git/                    # .gitconfig, global ignore, aliases
│   ├── shells/
│   │   ├── cmd/                # Autorun, doskey macros, prompt tweaks
│   │   ├── powershell/         # $PROFILE, modules, helper functions
│   │   └── bash/               # .bashrc, .bash_aliases, WSL / Termux configs
│   ├── editors/                # VS Code, Notepad++, Neovim, etc.
│   └── terminal/               # Windows Terminal, ConEmu, tmux, etc.
├── scripts/                    # Standalone reusable automation scripts
│   ├── cmd/                    # .cmd / .bat launchers and wrappers
│   ├── powershell/             # .ps1 system, env, and tool scripts
│   ├── bash/                   # .sh scripts for Linux, WSL, Git Bash, Termux
│   ├── js/                     # Node.js / bookmarklet / CLI scripts
│   └── python/                 # .py utility scripts
├── userscripts/                # Tampermonkey / Violentmonkey (*.user.js)
│   ├── global/                 # Cross-site scripts (performance, UI, QoL)
│   ├── ai-chats/               # AI Studio, Arena, ChatGPT, Claude, Gemini
│   └── sites/                  # Site-specific tweaks (GitHub, YouTube, etc.)
├── registry/                   # Windows .reg tweaks (modular & reversible)
│   ├── explorer/               # Context menus, folder views, hidden files
│   ├── system/                 # Env vars, services, startup, UAC, long paths
│   ├── performance/            # Visual effects, animations, priority tweaks
│   ├── privacy/                # Telemetry, tracking, background bloat off
│   ├── theming/                # Dark mode, fonts, desktop visual tweaks
│   └── revert/                 # Rollback .reg files matching each tweak
├── bootstrap/                  # Fresh-machine / browser / feature setup
│   ├── windows/                # Windows setup entrypoints (.cmd / .ps1)
│   ├── linux/                  # Linux / Termux / WSL setup (.sh)
│   └── packages/               # winget, scoop, choco, apt, npm lists
├── docs/                       # Quick references & cheatsheets
│   ├── cheatsheets/            # CMD, PowerShell, Git, gh CLI, Bash, etc.
│   ├── browser-flags/          # Supermium / Chromium switch references
│   └── registry-notes/         # Key paths, DWORDs, OS-version notes
└── templates/                  # Starter skeletons (.cmd, .ps1, .sh, .reg, .user.js)
```