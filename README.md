# dotfiles

OS configs, system tweaks, browser setups, automation tools, and quick references — using **literal target paths** for direct deployment.

## Structure

```text
dotfiles/
├── windows/                        # Windows configs, registry tweaks & themes
│   ├── USERPROFILE/                # Mirrors %USERPROFILE%\ (e.g. aliases.cmd)
│   ├── APPDATA/                    # Mirrors %APPDATA%\ (Roaming app configs)
│   ├── LOCALAPPDATA/               # Mirrors %LOCALAPPDATA%\ (e.g. lf/, clink/)
│   ├── regfiles/                   # Modular .reg tweaks by category
│   │   ├── browsers/               # Browser launch flags & URL handler tweaks
│   │   ├── explorer/               # Context menus, folder views, hidden files
│   │   ├── input/                  # Mouse, touchpad, scroll wheel tweaks
│   │   ├── performance/            # Animations, visual effects, priority
│   │   ├── privacy/                # Telemetry, tracking, background bloat
│   │   ├── system/                 # Env vars, services, startup, UAC, long paths
│   │   └── revert/                 # Clean rollback .reg files
│   ├── themes/                     # Text-only .theme INI files (basic, high-contrast)
│   └── bin/                        # Windows PATH helpers & launchers
├── linux/                          # Linux / WSL / Termux home & XDG configs
│   ├── .config/                    # Mirrors ~/.config/ (symlink / stow ready)
│   │   ├── nvim/                   # Neovim config
│   │   ├── git/                    # Git config & global ignore
│   │   └── shell/                  # .bashrc, aliases, env, prompt
│   └── bin/                        # ~/.local/bin helpers
├── browsers/                       # Browser configs, flags & launch automation
│   ├── supermium/                  # launch.cmd, flags, prefs, extensions
│   ├── chromium/                   # Shared Chromium policies & switches
│   └── firefox/                    # user.js, userChrome.css, policies
├── scripts/                        # Purpose-driven scripts & tool extensions
│   ├── tools/
│   │   └── tampermonkey/           # *.user.js scripts (global, AI chats, sites)
│   ├── automation/                 # Routine task & feature-adding scripts
│   └── setup/                      # Fresh-machine bootstrap & package lists
├── docs/                           # Quick references & system notes
│   ├── cheatsheets/                # Shell, git, gh, shortcuts, regex
│   └── notes/                      # Browser flags, registry paths, quirks
└── templates/                      # Starter skeletons (.reg, .user.js, scripts)
```