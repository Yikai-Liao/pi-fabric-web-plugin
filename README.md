# Pi Fabric Web Plugin

A small [PI WEB](https://pi-web.dev/plugins) adapter for [`pi-fabric`](https://github.com/monotykamary/pi-fabric).

Pi Fabric is a Pi **extension**. Its `fabric_exec` tool and `/fabric` command continue to run in the Pi session daemon; this browser plugin adds a **Fabric** workspace panel and action-palette shortcuts that insert `/fabric` commands into the web prompt. PI WEB's stable plugin API exposes prompt editing, not prompt submission; after insertion, send the prompt normally.

## Install

Install this repository as a Pi package from PI WEB's **Settings → Pi packages**:

```text
git:github.com/Yikai-Liao/pi-fabric-web-plugin
```

Then reload the browser and enable **Pi Fabric** under **Settings → PI WEB plugins**. The target machine must also have `pi-fabric` loaded by Pi; this repository only supplies the browser UI adapter.

For local development:

```sh
mkdir -p ~/.pi-web/plugins
ln -s "$PWD" ~/.pi-web/plugins/pi-fabric
```

Reload PI WEB after edits.

## Check

```sh
node check.mjs
```
