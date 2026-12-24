---
name: install-shizuku
description: Install Shizuku and set up rish (shell UID 2000) in Termux, or repair it. Use when rish fails (Request timeout, Server is not running, Permission denied) or when shell access is needed.
---

# Install Shizuku + rish

Goal: `RISH_APPLICATION_ID=com.termux ~/shizuku/rish -c '<command>'` runs as `uid=2000(shell)`.

Needs Android 11+ (wireless debugging), the Termux app (`com.termux`) and a tool that runs commands in it. If there is no such tool, tell the user to set up Termux first and stop. Pairing and starting need Wi-Fi; once Shizuku is running, rish works through a local connection.

Before installing, tell the user what this does: Shizuku lets the apps they allow run commands with adb-level access, which is broad control of the phone. Go on only if they agree.

Written for Shizuku v13.6.0. Menu names can differ by version, phone and language.

## 0. Check first

```sh
getprop ro.build.version.release; getprop ro.build.version.sdk; getprop ro.product.manufacturer
pm list packages | grep -i shizuku
ls -l ~/shizuku/rish ~/shizuku/rish_shizuku.dex
RISH_APPLICATION_ID=com.termux ~/shizuku/rish -c 'id' 2>&1 | head -3
```

| Result | Go to |
|---|---|
| `uid=2000(shell)` | Already working: step 6 |
| No `moe.shizuku.privileged.api` package | Step 1 |
| Package there, rish files missing | Steps 1 and 2, skip 3, then 5 |
| `Request timeout`, `Server is not running` or `Permission denied` | Troubleshooting. Don't reinstall |

## 1. Download the latest APK (don't guess the filename)

The filename changes every release. Get it from the GitHub API:

```sh
command -v curl unzip file || pkg install -y curl unzip file
url=$(curl -fsSL https://api.github.com/repos/RikkaApps/Shizuku/releases/latest \
  | grep -o '"browser_download_url": *"[^"]*\.apk"' | head -1 | cut -d'"' -f4)
echo "$url"
curl -fL -o ~/shizuku.apk "$url"
ls -lh ~/shizuku.apk && file ~/shizuku.apk
```

Must be an Android package (APK), about 2.5 MB. If curl fails or the URL is empty, stop and check the API's answer.

## 2. Extract rish from the APK (no export needed)

```sh
mkdir -p ~/rish_extract ~/shizuku
unzip -o -q ~/shizuku.apk 'assets/rish' 'assets/rish_shizuku.dex' -d ~/rish_extract
cp -f ~/rish_extract/assets/rish ~/rish_extract/assets/rish_shizuku.dex ~/shizuku/
chmod 700 ~/shizuku/rish
chmod 400 ~/shizuku/rish_shizuku.dex
```

- `cp -f` is needed: plain `cp` can't overwrite the read-only dex when this is run again.
- The dex must be read-only: on Android 14+, app_process can't load a writable one.

## 3. Install the APK

```sh
termux-open --content-type application/vnd.android.package-archive ~/shizuku.apk
```

Tell the user: allow Termux to install unknown apps if asked, then tap **Install**.

Don't use `am start` with a `file://` link: the installer normally can't read Termux's private files.

## 4. The user starts Shizuku

**On Xiaomi, Redmi and POCO, do the Xiaomi section below first.**

Tell the user:

1. Turn on **Developer options**, then in them **USB debugging** and **Wireless debugging** (needs Wi-Fi).
2. In Shizuku, under **Start via Wireless debugging**, tap **Pairing**.
3. In **Wireless debugging**, tap **Pair device with pairing code**, and type the code into **Shizuku's notification**.
4. Back in Shizuku, tap **Start**. If it doesn't start, turn Wireless debugging off and on, then try again.

Wait for the user to say it's running.

## 5. Allow Termux and test

Tell the user to watch for a Shizuku prompt and allow it: rish gives up after about 5 seconds. Then run:

```sh
RISH_APPLICATION_ID=com.termux ~/shizuku/rish -c 'id; cmd wifi status | head -3' 2>&1 | head -10
```

Expected: `uid=2000(shell) gid=2000(shell) ...`.

If the prompt was missed, run it again, or have the user allow Termux in Shizuku's list of authorized apps. Termux may only be listed after rish has run once.

Always set the app id: the script's default is `PKG`.

## Troubleshooting

**`Request timeout`**: Shizuku didn't answer in time. Usually the phone put the app to sleep.
1. Have the user open the Shizuku app, then try again. This alone can be enough.
2. If it works, turn off battery optimization for both Shizuku and Termux, which may stop it coming back. On Xiaomi, Redmi and POCO, see the section below.
3. If it still fails, check that Termux is allowed in Shizuku.

**`Server is not running`**: open Shizuku and tap **Start**. This is normal after a reboot. Pairing isn't needed again.

**`Permission denied`** from rish itself: allow Termux in Shizuku's list of authorized apps.

**After a reboot**: Shizuku has to be started again. From v13.6.0, on Android 13+, it can start by itself on a trusted Wi-Fi.

**Shizuku keeps stopping**: keep USB debugging and Developer options on, let Shizuku run in the background, set the default USB configuration to **No data transfer**, and turn on **Disable adb authorization timeout**.

### Xiaomi, Redmi, POCO

- For both Shizuku and Termux: turn on **Autostart**, and set battery to **No restrictions**.
- Lock Shizuku in the recent apps screen, so clearing apps doesn't close it.
- If pairing fails right after tapping "Enter pairing code": set the notification style to **Android** (Settings > Notifications > Notification shade).
- If adb permissions are limited: turn on **USB debugging (Security options)** in Developer options. It's separate from USB debugging.
- Don't use the scan in Xiaomi's Security app: it turns off Developer options.

## 6. Save the note and tell the user the trigger

Write `notes/shizuku-rish.md`. Fill in the `<...>` parts from this phone, and list as verified only what was run on it:

````markdown
# Shizuku / rish: shell UID 2000

<manufacturer>, Android <release> (SDK <sdk>). Termux is allowed in Shizuku.

Use rish for shell commands (NOT plain Termux `cmd wifi`):

```sh
RISH_APPLICATION_ID=com.termux ~/shizuku/rish -c '<command>'
```

Verified on <date>: <commands that worked>.

If it says `Request timeout`: open the Shizuku app and try again.
If it says `Server is not running`: open Shizuku and tap Start.
More: skills/install-shizuku/SKILL.md, Troubleshooting.

Ask the user before commands that change settings, remove apps or delete data.

Files: `~/shizuku/rish` + `~/shizuku/rish_shizuku.dex` (chmod 400).
````

Then tell the user:

> Just say **"use rish"** next time, and I'll run it through `RISH_APPLICATION_ID=com.termux ~/shizuku/rish -c '...'`.

If they keep an instructions file for their agents (such as `AGENTS.md`), suggest linking `notes/shizuku-rish.md` there, so future chats use rish instead of plain Termux.

## Rules and notes

- rish gives broad control of the phone. **Ask the user before any command that changes settings, removes apps or deletes data.** Reading is fine.
- Plain Termux is a normal app UID: `cmd wifi` from there is suggestion-only. Only rish (shell UID) is privileged.
- `cmd wifi connect-network` may not be allowed on every Android version. It can change the Wi-Fi connection, so ask first.
- Run `dumpsys`, `settings`, `am`, `pm`, `svc`, `input`, `wm` and `cmd` through rish, not plain Termux.
